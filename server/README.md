# 2gist server (Phase B, Neon platform)

Status: Neon project `2gist` (branch `production`, `aws-eu-central-1`) is
provisioned via the Neon MCP connection. Managed Auth, Realtime, and AI
Gateway are enabled. `schema.sql` is applied. Function slug `api` is
deployed with a minimal health handler. The frontend still runs on
Supabase until the cutover in step 6 below.

Platform choice (updated after Neon setup): Neon Functions host the API,
Managed Better Auth handles login, Neon Realtime serves live queries.
The earlier Cloudflare Worker / Durable Objects scaffold has been removed.
The live API is `function/index.mjs`, deployed to the `api` function.
Managed Auth sends auth mail itself; Brevo is the production custom SMTP
choice (see step 3). `src/email.ts` is parked reference code for a
self-managed fallback and is not imported by the function.

## Activate, in order

1. **Neon**: create a project, copy the pooled connection string into
   `DATABASE_URL` (Worker secret, never in git).
2. **Better Auth tables**: generate the Drizzle schema (`user`, `session`,
   `account`, `verification`) with the Better Auth CLI and push it to Neon.
   Configure `advanced.database.generateId` to return `crypto.randomUUID()`
   so ids match the text keys in `schema.sql`.
3. **Better Auth wiring** in `src/index.ts`: mount the auth handler at
   `/api/auth/*`, Google provider + email OTP (magic link) plugin, and a
   `databaseHooks.user.create.after` hook that calls
   `select public.create_profile_for_user($1, $2, $3, $4)`.
   Configure Brevo as custom SMTP on the Neon Auth branch for production
mail (shared SMTP works for development codes). `src/email.ts` is parked
reference code, not part of the live path.
4. **Schema**: apply `schema.sql` to Neon (psql or the Neon SQL editor).
   It assumes Better Auth's `user` table already exists.
5. **Data endpoints** in `src/index.ts`, each checking `is_member` /
   `is_conversation_owner` / self-ownership in SQL before touching rows:
   - `GET /api/conversations` → `select * from get_my_conversations($1)`
   - `POST /api/conversations/direct` → `start_direct_conversation($1, $2)`
   - `POST /api/conversations/group` → `create_group_conversation($1, $2, $3)`
   - `GET /api/conversations/:id/messages?before=<iso>&limit=30`
   - `POST /api/conversations/:id/messages` → insert, then POST the row to
     the room DO at `/broadcast`
   - `PATCH /api/messages/:id`, `DELETE /api/messages/:id` (own only, then broadcast)
   - `POST /api/messages/:id/reactions` (toggle own, then broadcast)
   - `GET /api/conversations/:id/members`
   - `POST /api/conversations/:id/read` → update `last_read_at`, broadcast `read`
   - `GET /api/profiles?search=` and `GET /api/messages?search=`
     (full-text: `to_tsvector('simple', body) @@ plainto_tsquery('simple', $1)`)
   - `PATCH /api/profile` (self only)
6. **Socket route**: replace the 501 in `/api/rooms/:id/socket` with real
   session validation, then forward the upgrade to the Room DO with the
   `x-2gist-user` header. Frontend hook swap happens here (fetch + WebSocket
   behind the existing hook interfaces), then Supabase is removed.
7. **Cutover**: copy data (profiles without passwords; users sign in again
   via Google or magic link), deploy the Worker, point the frontend API
   base at it, keep the previous frontend build as rollback.

## Authorization rules (ported from the old RLS policies)

- Profiles: readable by signed-in users, writable by self only.
- Conversations: members only. Metadata updates by owners only.
- Members: visible to members. Insert: self, or owner adding others.
  Update/delete: self only.
- Messages: members only. Insert as self. Edit/delete own only.
- Reactions: members of the message's room. Insert/delete own only.

## Environment variables (Worker secrets)

- `DATABASE_URL` — Neon pooled connection string
- `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- `BREVO_API_KEY` (v3 key from Brevo settings), `BREVO_SENDER_EMAIL`
  (must be a verified sender in Brevo; use the account email until a 2gist
  domain is verified), `BREVO_SENDER_NAME` (optional, default `2gist`)

## Cost on free tiers

Neon free (0.5 GB, scale-to-zero), Workers free (100k requests/day),
Durable Objects free (100k requests/day, 100k row writes/day, SQLite
backend, hibernation keeps duration near zero for chat). Verify quotas
at activation time; they change.
