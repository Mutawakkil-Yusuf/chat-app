-- 2gist schema for Neon Postgres (Phase B port of supabase/migrations).
-- Run AFTER Better Auth has created its user/session/account tables:
-- profiles.id references neon_auth."user" (id) on Managed Auth (uuid).
--
-- There is intentionally no Row Level Security here. The only client with
-- DATABASE_URL is the Neon Function API (server/function/index.mjs), which
-- enforces authorization per endpoint. Rules enforced there (ported from
-- the old RLS policies):
--   profiles:   read by signed-in users, update self only
--   conversations: members only; metadata updates by owners only
--   members:    visible to members; insert self, or owner adds others;
--               update/delete self only
--   messages:   members only; insert as self; edit/delete own only
--   reactions:  members of the message's room; insert/delete own only

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references neon_auth."user" (id) on delete cascade,
  username text not null unique,
  display_name text not null,
  avatar_url text,
  bio text,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

do $$
begin
  if not exists (select 1 from pg_type where typname = 'conversation_kind') then
    create type public.conversation_kind as enum ('direct', 'group');
  end if;
end$$;

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind public.conversation_kind not null default 'direct',
  title text,
  created_by uuid references public.profiles (id) on delete set null,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member',
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default to_timestamp(0),
  primary key (conversation_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  reply_to_id uuid references public.messages (id) on delete set null,
  edited_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.message_reactions (
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

create index if not exists conversation_members_user_idx
  on public.conversation_members (user_id);
create index if not exists conversation_members_conversation_idx
  on public.conversation_members (conversation_id);
create index if not exists messages_conversation_created_idx
  on public.messages (conversation_id, created_at desc);
create index if not exists messages_sender_idx on public.messages (sender_id);
create index if not exists messages_body_search_idx
  on public.messages using gin (to_tsvector('simple', body));
create index if not exists message_reactions_message_idx
  on public.message_reactions (message_id);
create index if not exists conversations_last_message_idx
  on public.conversations (last_message_at desc);
create index if not exists profiles_username_idx on public.profiles (username);

-- Membership helpers (called by the Worker with the session user id).
create or replace function public.is_member(p_conversation uuid, p_user uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.conversation_members
    where conversation_id = p_conversation and user_id = p_user
  );
$$;

create or replace function public.is_message_member(p_message uuid, p_user uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.messages m
    where m.id = p_message and public.is_member(m.conversation_id, p_user)
  );
$$;

create or replace function public.is_conversation_owner(p_conversation uuid, p_user uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.conversation_members
    where conversation_id = p_conversation
      and user_id = p_user
      and role = 'owner'
  );
$$;

-- Keep conversation ordering fresh whenever a message is inserted.
create or replace function public.touch_conversation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  update public.conversations
  set last_message_at = new.created_at
  where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists on_message_created on public.messages;
create trigger on_message_created
  after insert on public.messages
  for each row execute function public.touch_conversation();

-- Profile bootstrap, retry-safe on username collision.
-- The Worker calls this right after Better Auth creates a user (database
-- hook), and idempotently on first session if the hook ever misses.
create or replace function public.create_profile_for_user(
  p_user_id uuid,
  p_email text,
  p_name text,
  p_avatar_url text
)
returns void
language plpgsql
set search_path = public
as $$
declare
  base_username text;
  candidate text;
  attempt int := 0;
begin
  base_username := coalesce(
    nullif(split_part(coalesce(p_email, ''), '@', 1), ''),
    'user'
  );
  base_username := regexp_replace(base_username, '[^a-zA-Z0-9_]+', '_', 'g');
  base_username := left(base_username, 24);
  if base_username = '' then
    base_username := 'user';
  end if;

  loop
    attempt := attempt + 1;
    candidate := base_username || '_' || substr(md5(p_user_id::text || attempt::text), 1, 6);
    begin
      insert into public.profiles (id, username, display_name, avatar_url)
      values (
        p_user_id,
        candidate,
        coalesce(nullif(p_name, ''), base_username),
        nullif(p_avatar_url, '')
      )
      on conflict (id) do nothing;
      exit;
    exception when unique_violation then
      if attempt >= 5 then
        raise;
      end if;
    end;
  end loop;
end;
$$;

-- Conversation list with last message, unread count and (for DMs) the other user.
create or replace function public.get_my_conversations(p_user uuid)
returns table (
  id uuid,
  kind public.conversation_kind,
  title text,
  last_message_at timestamptz,
  last_message_body text,
  last_message_sender_id uuid,
  last_read_at timestamptz,
  unread_count bigint,
  other_user_id uuid,
  other_user_name text,
  other_user_avatar text,
  other_user_last_seen timestamptz,
  member_ids uuid[]
)
language sql
stable
set search_path = public
as $$
  with mine as (
    select c.id, c.kind, c.title, c.last_message_at, m.last_read_at
    from public.conversation_members m
    join public.conversations c on c.id = m.conversation_id
    where m.user_id = p_user
  )
  select
    mine.id,
    mine.kind,
    mine.title,
    mine.last_message_at,
    lm.body,
    lm.sender_id,
    mine.last_read_at,
    coalesce((
      select count(*)
      from public.messages msg
      where msg.conversation_id = mine.id
        and msg.created_at > mine.last_read_at
        and msg.sender_id <> p_user
    ), 0),
    ou.other_user_id,
    ou.other_user_name,
    ou.other_user_avatar,
    ou.other_user_last_seen,
    (select array_agg(cm.user_id) from public.conversation_members cm where cm.conversation_id = mine.id)
  from mine
  left join lateral (
    select msg.body, msg.sender_id
    from public.messages msg
    where msg.conversation_id = mine.id
    order by msg.created_at desc
    limit 1
  ) lm on true
  left join lateral (
    select p.id as other_user_id, p.display_name as other_user_name,
           p.avatar_url as other_user_avatar, p.last_seen_at as other_user_last_seen
    from public.conversation_members cm2
    join public.profiles p on p.id = cm2.user_id
    where cm2.conversation_id = mine.id and cm2.user_id <> p_user
    limit 1
  ) ou on true
  order by mine.last_message_at desc nulls last;
$$;

-- Idempotently fetch or create a 1:1 conversation.
create or replace function public.start_direct_conversation(p_user uuid, other_user uuid)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  existing uuid;
  created uuid;
begin
  if other_user = p_user then
    raise exception 'Cannot start a conversation with yourself';
  end if;

  select c.id into existing
  from public.conversations c
  join public.conversation_members a on a.conversation_id = c.id and a.user_id = p_user
  join public.conversation_members b on b.conversation_id = c.id and b.user_id = other_user
  where c.kind = 'direct'
  limit 1;

  if existing is not null then
    return existing;
  end if;

  insert into public.conversations (kind, created_by)
  values ('direct', p_user)
  returning id into created;

  insert into public.conversation_members (conversation_id, user_id)
  values (created, p_user), (created, other_user);

  return created;
end;
$$;

-- Create a group conversation with the given members plus the caller.
create or replace function public.create_group_conversation(
  p_user uuid,
  p_title text,
  p_member_ids uuid[]
)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  created uuid;
  everyone uuid[];
begin
  everyone := array(select distinct unnest(coalesce(p_member_ids, '{}'::uuid[]) || p_user));

  insert into public.conversations (kind, title, created_by)
  values ('group', coalesce(nullif(p_title, ''), 'New group'), p_user)
  returning id into created;

  insert into public.conversation_members (conversation_id, user_id, role)
  select created, uid, case when uid = p_user then 'owner' else 'member' end
  from unnest(everyone) as uid
  on conflict do nothing;

  return created;
end;
$$;

-- ---------------------------------------------------------------------------
-- Launch extras (added after first cutover; all idempotent):
-- blocks, reports, client error log, web-push subscriptions.
-- The Worker enforces: blocked senders are hidden and cannot DM either
-- direction; reports are owner-only readable; client_errors accepts
-- anonymous posts (capped in the Worker).
-- ---------------------------------------------------------------------------

create table if not exists public.typing_signals (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  display_name text not null,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  target_type text not null check (target_type in ('message', 'user')),
  target_message_id uuid references public.messages (id) on delete cascade,
  target_user_id uuid references public.profiles (id) on delete cascade,
  reason text not null check (reason in ('spam', 'harassment', 'threats', 'sexual', 'other')),
  note text check (char_length(note) <= 500),
  status text not null default 'open' check (status in ('open', 'reviewed', 'actioned', 'dismissed')),
  created_at timestamptz not null default now()
);
create index if not exists reports_status_created_idx
  on public.reports (status, created_at desc);

create table if not exists public.client_errors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  message text not null,
  stack text,
  url text,
  created_at timestamptz not null default now()
);
create index if not exists client_errors_created_idx
  on public.client_errors (created_at desc);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions (user_id);
create index if not exists message_reactions_user_created_idx
  on public.message_reactions (user_id, created_at desc);

-- Block-aware conversation list: messages from people I blocked do not
-- count as unread and never become the list snippet.
create or replace function public.get_my_conversations(p_user uuid)
returns table (
  id uuid, kind public.conversation_kind, title text, last_message_at timestamptz,
  last_message_body text, last_message_sender_id uuid, last_read_at timestamptz,
  unread_count bigint, other_user_id uuid, other_user_name text,
  other_user_avatar text, other_user_last_seen timestamptz, member_ids uuid[]
)
language sql stable set search_path = public
as $$
  with mine as (
    select c.id, c.kind, c.title, c.last_message_at, m.last_read_at
    from public.conversation_members m
    join public.conversations c on c.id = m.conversation_id
    where m.user_id = p_user
  )
  select
    mine.id, mine.kind, mine.title, mine.last_message_at,
    lm.body, lm.sender_id, mine.last_read_at,
    coalesce((
      select count(*) from public.messages msg
      where msg.conversation_id = mine.id
        and msg.created_at > mine.last_read_at
        and msg.sender_id <> p_user
        and not exists (select 1 from public.blocks b where b.blocker_id = p_user and b.blocked_id = msg.sender_id)
    ), 0),
    ou.other_user_id, ou.other_user_name, ou.other_user_avatar, ou.other_user_last_seen,
    (select array_agg(cm.user_id) from public.conversation_members cm where cm.conversation_id = mine.id)
  from mine
  left join lateral (
    select msg.body, msg.sender_id from public.messages msg
    where msg.conversation_id = mine.id
      and not exists (select 1 from public.blocks b where b.blocker_id = p_user and b.blocked_id = msg.sender_id)
    order by msg.created_at desc limit 1
  ) lm on true
  left join lateral (
    select p.id as other_user_id, p.display_name as other_user_name,
           p.avatar_url as other_user_avatar, p.last_seen_at as other_user_last_seen
    from public.conversation_members cm2
    join public.profiles p on p.id = cm2.user_id
    where cm2.conversation_id = mine.id and cm2.user_id <> p_user
    limit 1
  ) ou on true
  order by mine.last_message_at desc nulls last;
$$;

-- ---------------------------------------------------------------------------
-- Media attachments were briefly shipped (image/voice uploads proxied
-- through the Function to the private "2gist-media" bucket) and then
-- removed at the owner's request. The columns below are retained so the
-- feature can return without a data migration; they are unused and nulled
-- by the current API. Body length is capped at 4000 characters.
-- ---------------------------------------------------------------------------

alter table public.messages
  add column if not exists attachment_kind text check (attachment_kind in ('image', 'audio'));
alter table public.messages
  add column if not exists attachment_key text;
alter table public.messages
  add column if not exists attachment_size int;
alter table public.messages drop constraint if exists messages_body_check;
alter table public.messages
  add constraint messages_body_check check (char_length(body) <= 4000);
