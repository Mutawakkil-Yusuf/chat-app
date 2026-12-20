// 2gist API on Neon Functions.
// Postgres over Neon's SQL HTTP endpoint, JWT verification with WebCrypto
// against the branch JWKS, live queries sealed with @neon/realtime/server.
// Authorization is enforced here, per endpoint, before any data access.
import { createRealtime, rawSql } from "@neon/realtime/server";

const ALLOWED_ORIGINS = [
  "http://localhost:4173",
  "http://localhost:5173",
  "http://127.0.0.1:4173",
  "http://127.0.0.1:5173",
  "https://ripple-chatz.vercel.app",
  "https://2gist.vercel.app",
];
const DEFAULT_JWKS_URL =
  "https://ep-weathered-leaf-bhjtwu7z.neonauth.c-10.eu-central-1.aws.neon.tech/neondb/auth/.well-known/jwks.json";
const DEFAULT_ISSUER =
  "https://ep-weathered-leaf-bhjtwu7z.neonauth.c-10.eu-central-1.aws.neon.tech/neondb/auth";

const MSG_SELECT =
  "select m.id, m.conversation_id, m.sender_id, m.body, m.reply_to_id, m.edited_at, m.created_at, " +
  "json_build_object('id', p.id, 'display_name', p.display_name, 'username', p.username, 'avatar_url', p.avatar_url) as sender, " +
  "coalesce((select json_agg(json_build_object('message_id', r.message_id, 'user_id', r.user_id, 'emoji', r.emoji)) from public.message_reactions r where r.message_id = m.id), '[]'::json) as message_reactions, " +
  "case when rm.id is null then null else json_build_object('id', rm.id, 'body', rm.body, 'sender_id', rm.sender_id, 'sender', json_build_object('id', rp.id, 'display_name', rp.display_name)) end as reply_to " +
  "from public.messages m " +
  "join public.profiles p on p.id = m.sender_id " +
  "left join public.messages rm on rm.id = m.reply_to_id " +
  "left join public.profiles rp on rp.id = rm.sender_id";

function dbNameFromUrl() {
  try {
    return new URL(process.env.DATABASE_URL).pathname.slice(1) || "neondb";
  } catch {
    return "neondb";
  }
}

const realtime = process.env.NEON_REALTIME_SECRET
  ? createRealtime({ secret: process.env.NEON_REALTIME_SECRET, db: dbNameFromUrl() })
  : null;

let jwksCache = null;

function sqlEndpoint() {
  const url = new URL(process.env.DATABASE_URL);
  const host = url.hostname.replace(/-pooler\./, ".");
  return "https://" + host + "/sql";
}

async function sql(query, params = []) {
  const res = await fetch(sqlEndpoint(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Neon-Connection-String": process.env.DATABASE_URL,
    },
    body: JSON.stringify({ query, params }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const hint = data && (data.message || data.error || res.statusText);
    throw new Error("database error: " + hint);
  }
  const rows = (data && data.rows) || [];
  const fields = (data && data.fields) || [];
  return rows.map((row) => {
    if (!Array.isArray(row)) return row;
    const obj = {};
    fields.forEach((field, i) => {
      obj[field.name] = row[i];
    });
    return obj;
  });
}

function b64urlToBytes(text) {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

async function verifyToken(token) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("bad token");
  const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
  const jwksUrl = process.env.NEON_AUTH_JWKS_URL || DEFAULT_JWKS_URL;
  if (!jwksCache) {
    const res = await fetch(jwksUrl);
    if (!res.ok) throw new Error("jwks unavailable");
    jwksCache = await res.json();
  }
  const keys = jwksCache.keys || [];
  const jwk = keys.find((k) => k.kid === header.kid) || keys[0];
  if (!jwk) throw new Error("no signing key");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "Ed25519" }, false, ["verify"]);
  const valid = await crypto.subtle.verify(
    { name: "Ed25519" },
    key,
    b64urlToBytes(parts[2]),
    new TextEncoder().encode(parts[0] + "." + parts[1]),
  );
  if (!valid) throw new Error("bad signature");
  const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
  const now = Math.floor(Date.now() / 1000);
  if (payload.exp && payload.exp < now) throw new Error("token expired");
  const issuer = process.env.NEON_AUTH_ISSUER || new URL(jwksUrl).origin;
  if (payload.iss && payload.iss !== issuer) throw new Error("bad issuer");
  return payload;
}

async function authUser(request) {
  const header = request.headers.get("authorization") || "";
  const queryToken = new URL(request.url).searchParams.get("token");
  const token = header.startsWith("Bearer ") ? header.slice(7) : queryToken;
  if (!token) return null;
  try {
    const payload = await verifyToken(token);
    const id = payload.sub || payload.id || payload.user_id;
    if (!id) return null;
    return {
      id,
      email: payload.email || null,
      name: payload.name || null,
      picture: payload.picture || payload.image || null,
    };
  } catch {
    return null;
  }
}

function json(request, body, status = 200) {
  const origin = request.headers.get("origin") || "";
  const headers = { "Content-Type": "application/json" };
  if (ALLOWED_ORIGINS.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
    headers["Access-Control-Allow-Methods"] = "GET, POST, PATCH, DELETE, OPTIONS";
  }
  return Response.json(body, { status, headers });
}

function err(request, status, message) {
  return json(request, { error: { message } }, status);
}

async function bodyJson(request) {
  return request.json().catch(() => ({}));
}

async function ensureProfile(user) {
  let rows = await sql("select * from public.profiles where id = $1::uuid", [user.id]);
  if (!rows[0]) {
    await sql("select public.create_profile_for_user($1::uuid, $2, $3, $4)", [
      user.id,
      user.email,
      user.name,
      user.picture,
    ]);
    rows = await sql("select * from public.profiles where id = $1::uuid", [user.id]);
  }
  return rows[0] || null;
}

async function isMember(conversationId, userId) {
  const rows = await sql("select public.is_member($1::uuid, $2::uuid) as ok", [
    conversationId,
    userId,
  ]);
  return rows[0] && rows[0].ok === true;
}

async function getMessageRow(id) {
  const rows = await sql(MSG_SELECT + " where m.id = $1::uuid", [id]);
  return rows[0] || null;
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      const origin = request.headers.get("origin") || "";
      const headers = {};
      if (ALLOWED_ORIGINS.includes(origin)) {
        headers["Access-Control-Allow-Origin"] = origin;
        headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
        headers["Access-Control-Allow-Methods"] = "GET, POST, PATCH, DELETE, OPTIONS";
      }
      return new Response(null, { status: 204, headers });
    }

    try {
      if (path === "/health") {
        let db = false;
        try {
          await sql("select 1 as x");
          db = true;
        } catch {
          db = false;
        }
        return json(request, { ok: true, service: "2gist-api", phase: "api-v2", db });
      }

      const user = await authUser(request);
      if (!user) return err(request, 401, "Sign in required");
      await ensureProfile(user);

      if (path === "/api/events" && request.method === "GET") {
        const encoder = new TextEncoder();
        let timer = null;
        let cancelled = false;
        let inFlight = false;
        let lastSentAt = Date.now();
        let lastMessageAt = new Date(Date.now() - 5000).toISOString();
        let lastMembersHash = "";
        let lastTypingHash = "";
        let lastPresenceHash = "";
        const stream = new ReadableStream({
          start(controller) {
            const send = (payload) => {
              try {
                controller.enqueue(encoder.encode("data: " + JSON.stringify(payload) + "\n\n"));
                lastSentAt = Date.now();
              } catch {
                cancelled = true;
              }
            };
            const tick = async () => {
              if (cancelled || inFlight) return;
              inFlight = true;
              try {
                const rows = await sql(
                  "select m.conversation_id, m.created_at from public.messages m " +
                    "join public.conversation_members cm on cm.conversation_id = m.conversation_id " +
                    "where cm.user_id = $1::uuid and m.created_at > $2::timestamptz order by m.created_at asc limit 100",
                  [user.id, lastMessageAt],
                );
                if (rows.length > 0) {
                  const ids = [...new Set(rows.map((r) => r.conversation_id))];
                  lastMessageAt = new Date(Math.max(...rows.map((r) => new Date(r.created_at).getTime()))).toISOString();
                  send({ type: "messages", conversationIds: ids });
                }
                const memberRows = await sql(
                  "select cm.conversation_id, cm.user_id, cm.last_read_at from public.conversation_members cm " +
                    "where cm.conversation_id in (select conversation_id from public.conversation_members where user_id = $1::uuid) " +
                    "order by cm.conversation_id, cm.user_id",
                  [user.id],
                );
                const membersHash = JSON.stringify(memberRows);
                if (membersHash !== lastMembersHash) {
                  lastMembersHash = membersHash;
                  send({ type: "members" });
                }
                const typingRows = await sql(
                  "select ts.conversation_id, ts.user_id, ts.display_name from public.typing_signals ts " +
                    "join public.conversation_members cm on cm.conversation_id = ts.conversation_id and cm.user_id = $1::uuid " +
                    "where ts.user_id <> $1::uuid and ts.expires_at > now() order by ts.conversation_id, ts.display_name",
                  [user.id],
                );
                const typingHash = JSON.stringify(typingRows);
                if (typingHash !== lastTypingHash) {
                  lastTypingHash = typingHash;
                  const byConversation = {};
                  for (const row of typingRows) {
                    if (!byConversation[row.conversation_id]) byConversation[row.conversation_id] = [];
                    byConversation[row.conversation_id].push({
                      userId: row.user_id,
                      displayName: row.display_name,
                    });
                  }
                  send({ type: "typing", byConversation });
                }
                const presenceRows = await sql(
                  "select p.id, p.last_seen_at from public.profiles p where p.id = $1::uuid or exists (select 1 from public.conversation_members cm1 join public.conversation_members cm2 on cm1.conversation_id = cm2.conversation_id where cm1.user_id = $1::uuid and cm2.user_id = p.id)",
                  [user.id],
                );
                const presenceHash = JSON.stringify(presenceRows);
                if (presenceHash !== lastPresenceHash) {
                  lastPresenceHash = presenceHash;
                  send({ type: "presence", users: presenceRows });
                }
                if (Date.now() - lastSentAt > 15000) {
                  controller.enqueue(encoder.encode(": ping\n\n"));
                  lastSentAt = Date.now();
                }
              } catch {
                // Transient DB errors should not kill the stream.
              } finally {
                inFlight = false;
              }
            };
            send({ type: "ready" });
            void tick();
            timer = setInterval(() => void tick(), 2000);
          },
          cancel() {
            cancelled = true;
            if (timer) clearInterval(timer);
          },
        });
        const origin = request.headers.get("origin") || "";
        const headers = {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        };
        if (ALLOWED_ORIGINS.includes(origin)) {
          headers["Access-Control-Allow-Origin"] = origin;
          headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
        }
        return new Response(stream, { headers });
      }

      if (path === "/api/me" && request.method === "GET") {
        const profile = await ensureProfile(user);
        if (!profile) return err(request, 500, "Profile could not be loaded");
        return json(request, profile);
      }

      if (path === "/api/me/heartbeat" && request.method === "POST") {
        await sql("update public.profiles set last_seen_at = now() where id = $1::uuid", [user.id]);
        return json(request, { ok: true });
      }

      if (path === "/api/presence" && request.method === "GET") {
        const rows = await sql(
          "select p.id, p.last_seen_at from public.profiles p where p.id = $1::uuid or exists (select 1 from public.conversation_members cm1 join public.conversation_members cm2 on cm1.conversation_id = cm2.conversation_id where cm1.user_id = $1::uuid and cm2.user_id = p.id)",
          [user.id],
        );
        return json(request, { users: rows });
      }

      if (path === "/api/profile" && request.method === "PATCH") {
        const body = await bodyJson(request);
        const sets = [];
        const params = [];
        const add = (column, value) => {
          params.push(value);
          sets.push(column + " = $" + params.length);
        };
        if (typeof body.displayName === "string") add("display_name", body.displayName.slice(0, 80));
        if (typeof body.username === "string") {
          if (!/^[a-zA-Z0-9_]{3,24}$/.test(body.username)) {
            return err(request, 400, "Usernames use 3 to 24 letters, numbers, or underscores");
          }
          add("username", body.username);
        }
        if (typeof body.avatarUrl === "string") add("avatar_url", body.avatarUrl.slice(0, 2000) || null);
        if (typeof body.bio === "string") add("bio", body.bio.slice(0, 280) || null);
        if (sets.length === 0) return err(request, 400, "Nothing to update");
        params.push(user.id);
        const rows = await sql(
          "update public.profiles set " + sets.join(", ") + " where id = $" + params.length + "::uuid returning *",
          params,
        );
        return json(request, rows[0]);
      }

      if (path === "/api/conversations" && request.method === "GET") {
        const rows = await sql("select * from public.get_my_conversations($1::uuid)", [user.id]);
        return json(request, { conversations: rows });
      }

      if (path === "/api/conversations/direct" && request.method === "POST") {
        const body = await bodyJson(request);
        if (!body.otherUserId) return err(request, 400, "otherUserId is required");
        const rows = await sql("select public.start_direct_conversation($1::uuid, $2::uuid) as id", [
          user.id,
          body.otherUserId,
        ]);
        return json(request, { id: rows[0].id }, 201);
      }

      if (path === "/api/conversations/group" && request.method === "POST") {
        const body = await bodyJson(request);
        const memberIds = Array.isArray(body.memberIds) ? body.memberIds : [];
        if (memberIds.length > 50) return err(request, 400, "Too many members");
        const rows = await sql(
          "select public.create_group_conversation($1::uuid, $2, $3::uuid[]) as id",
          [user.id, typeof body.title === "string" ? body.title : null, memberIds],
        );
        return json(request, { id: rows[0].id }, 201);
      }

      if (path === "/api/live/seal" && request.method === "POST") {
        if (!realtime) return err(request, 503, "Realtime is not configured");
        const body = await bodyJson(request);
        const kind = body.kind;
        if (kind === "conversations") {
          const query = rawSql(
            "SELECT c.id, c.kind, c.title, c.last_message_at FROM public.conversations c INNER JOIN public.conversation_members cm ON cm.conversation_id = c.id WHERE cm.user_id = $1 ORDER BY c.last_message_at DESC",
            [user.id],
          );
          return json(request, await realtime.seal({ query }));
        }
        const conversationId = body.conversationId;
        if (typeof conversationId !== "string" || !conversationId) {
          return err(request, 400, "conversationId is required");
        }
        if (!(await isMember(conversationId, user.id))) {
          return err(request, 403, "You are not in this conversation");
        }
        const query =
          kind === "messages"
            ? rawSql(
                "SELECT m.id, m.conversation_id, m.sender_id, m.body, m.reply_to_id, m.edited_at, m.created_at FROM public.messages m INNER JOIN public.conversation_members cm ON cm.conversation_id = m.conversation_id WHERE cm.user_id = $1 AND m.conversation_id = $2 ORDER BY m.created_at DESC LIMIT 50",
                [user.id, conversationId],
              )
            : kind === "members"
              ? rawSql(
                  "SELECT cm.user_id, cm.conversation_id, cm.role, cm.last_read_at FROM public.conversation_members cm WHERE cm.conversation_id = $1 AND EXISTS (SELECT 1 FROM public.conversation_members mine WHERE mine.conversation_id = cm.conversation_id AND mine.user_id = $2)",
                  [conversationId, user.id],
                )
              : null;
        if (!query) return err(request, 400, "kind must be messages, members, or conversations");
        return json(request, await realtime.seal({ query }));
      }

      const convMatch = path.match(/^\/api\/conversations\/([^/]+)\/(messages|members|read|typing)$/);
      if (convMatch) {
        const conversationId = convMatch[1];
        const part = convMatch[2];
        if (!(await isMember(conversationId, user.id))) {
          return err(request, 403, "You are not in this conversation");
        }
        if (part === "members" && request.method === "GET") {
          const rows = await sql(
            "select cm.user_id, cm.role, cm.last_read_at, " +
              "json_build_object('id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url, 'last_seen_at', p.last_seen_at) as profile " +
              "from public.conversation_members cm join public.profiles p on p.id = cm.user_id " +
              "where cm.conversation_id = $1::uuid order by cm.joined_at",
            [conversationId],
          );
          return json(request, { members: rows });
        }
        if (part === "read" && request.method === "POST") {
          await sql(
            "update public.conversation_members set last_read_at = now() where conversation_id = $1::uuid and user_id = $2::uuid",
            [conversationId, user.id],
          );
          return json(request, { ok: true });
        }
        if (part === "typing" && request.method === "POST") {
          const body = await bodyJson(request);
          const displayName = typeof body.displayName === "string" ? body.displayName.slice(0, 80) : "";
          if (!displayName) return err(request, 400, "displayName is required");
          await sql(
            "insert into public.typing_signals (conversation_id, user_id, display_name, expires_at, updated_at) values ($1::uuid, $2::uuid, $3, now() + interval '6 seconds', now()) on conflict (conversation_id, user_id) do update set display_name = excluded.display_name, expires_at = excluded.expires_at, updated_at = now()",
            [conversationId, user.id, displayName],
          );
          return json(request, { ok: true });
        }
        if (part === "typing" && request.method === "GET") {
          const rows = await sql(
            "select user_id, display_name from public.typing_signals where conversation_id = $1::uuid and user_id <> $2::uuid and expires_at > now()",
            [conversationId, user.id],
          );
          return json(request, { typing: rows });
        }
        if (part === "messages" && request.method === "GET") {
          const before = url.searchParams.get("before");
          const limit = Math.min(50, Math.max(1, Number.parseInt(url.searchParams.get("limit") || "30", 10) || 30));
          const rows = await sql(
            MSG_SELECT +
              " where m.conversation_id = $1::uuid and ($2::timestamptz is null or m.created_at < $2::timestamptz) " +
              "order by m.created_at desc limit $3::int",
            [conversationId, before, limit],
          );
          return json(request, { messages: rows });
        }
        if (part === "messages" && request.method === "POST") {
          const body = await bodyJson(request);
          const text = typeof body.body === "string" ? body.body.trim() : "";
          if (!text || text.length > 4000) return err(request, 400, "Message must be 1 to 4000 characters");
          const replyToId = body.replyToId || null;
          const rows = await sql(
            "insert into public.messages (conversation_id, sender_id, body, reply_to_id) " +
              "select $1::uuid, $2::uuid, $3, $4::uuid " +
              "where public.is_member($1::uuid, $2::uuid) and ($4::uuid is null or exists (select 1 from public.messages rm where rm.id = $4::uuid and rm.conversation_id = $1::uuid)) " +
              "returning id",
            [conversationId, user.id, text, replyToId],
          );
          if (!rows[0]) return err(request, 403, "You are not in this conversation");
          const message = await getMessageRow(rows[0].id);
          return json(request, { message }, 201);
        }
        return err(request, 405, "Method not allowed");
      }

      const msgMatch = path.match(/^\/api\/messages\/([^/]+)(\/reactions)?$/);
      if (msgMatch) {
        const messageId = msgMatch[1];
        const existing = await sql("select sender_id from public.messages where id = $1::uuid", [messageId]);
        if (!existing[0]) return err(request, 404, "Message not found");
        if (msgMatch[2] && request.method === "POST") {
          const body = await bodyJson(request);
          const emoji = typeof body.emoji === "string" ? body.emoji : "";
          if (!emoji || emoji.length > 16) return err(request, 400, "emoji is required");
          const memberRows = await sql("select public.is_message_member($1::uuid, $2::uuid) as ok", [
            messageId,
            user.id,
          ]);
          if (!(memberRows[0] && memberRows[0].ok === true)) return err(request, 403, "You are not in this conversation");
          const mine = await sql(
            "select 1 as x from public.message_reactions where message_id = $1::uuid and user_id = $2::uuid and emoji = $3",
            [messageId, user.id, emoji],
          );
          if (mine[0]) {
            await sql("delete from public.message_reactions where message_id = $1::uuid and user_id = $2::uuid and emoji = $3", [
              messageId,
              user.id,
              emoji,
            ]);
          } else {
            await sql("insert into public.message_reactions (message_id, user_id, emoji) values ($1::uuid, $2::uuid, $3)", [
              messageId,
              user.id,
              emoji,
            ]);
          }
          const reactions = await sql(
            "select json_agg(json_build_object('message_id', r.message_id, 'user_id', r.user_id, 'emoji', r.emoji)) as reactions from public.message_reactions r where r.message_id = $1::uuid",
            [messageId],
          );
          return json(request, { reactions: (reactions[0] && reactions[0].reactions) || [] });
        }
        if (existing[0].sender_id !== user.id) return err(request, 403, "Only your own messages can change");
        if (request.method === "PATCH") {
          const body = await bodyJson(request);
          const text = typeof body.body === "string" ? body.body.trim() : "";
          if (!text || text.length > 4000) return err(request, 400, "Message must be 1 to 4000 characters");
          await sql("update public.messages set body = $3, edited_at = now() where id = $1::uuid and sender_id = $2::uuid", [
            messageId,
            user.id,
            text,
          ]);
          return json(request, { message: await getMessageRow(messageId) });
        }
        if (request.method === "DELETE") {
          await sql("delete from public.messages where id = $1::uuid and sender_id = $2::uuid", [messageId, user.id]);
          return json(request, { ok: true });
        }
        return err(request, 405, "Method not allowed");
      }

      if (path === "/api/search/users" && request.method === "GET") {
        const q = (url.searchParams.get("q") || "").trim();
        if (q.length < 2) return json(request, { users: [] });
        const like = "%" + q + "%";
        const rows = await sql(
          "select id, username, display_name, avatar_url, last_seen_at from public.profiles " +
            "where id <> $1::uuid and (display_name ilike $2 or username ilike $2) order by display_name limit 20",
          [user.id, like],
        );
        return json(request, { users: rows });
      }

      if (path === "/api/search/messages" && request.method === "GET") {
        const q = (url.searchParams.get("q") || "").trim();
        if (q.length < 2) return json(request, { messages: [] });
        const rows = await sql(
          "select m.id, m.conversation_id, m.body, m.created_at, " +
            "json_build_object('id', p.id, 'display_name', p.display_name) as sender " +
            "from public.messages m " +
            "join public.profiles p on p.id = m.sender_id " +
            "join public.conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id = $2::uuid " +
            "where to_tsvector('simple', m.body) @@ plainto_tsquery('simple', $1::text) " +
            "order by m.created_at desc limit 30",
          [q, user.id],
        );
        return json(request, { messages: rows });
      }

      return err(request, 404, "Not found");
    } catch (error) {
      return err(request, 500, String(error && error.message ? error.message : error).slice(0, 300));
    }
  },
};
