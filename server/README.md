# 2gist server (Neon platform)

Live chat backend: Neon Postgres, Managed Better Auth (Google + magic link),
Neon Functions (`api` slug), Neon Realtime live queries, Brevo SMTP for auth
mail, and Web Push for message notifications. The frontend is a Vite/React
PWA on Vercel (production: https://2gist.vercel.app).

## Layout

- `function/index.mjs` — the whole API. Zero-framework fetch handler:
  JWT verification against the branch JWKS (WebCrypto), Postgres over Neon's
  SQL HTTP endpoint, authorization enforced per endpoint before any data
  access. Persisted-data updates reach clients as sealed Realtime live
  queries (`/api/live/seal`); the SSE stream (`/api/events`) only carries
  typing, presence, and reaction-change hints.
- `schema.sql` — the full Postgres schema as an idempotent snapshot
  (tables, indexes, helpers, triggers, RPCs). Safe to re-apply.
- `function/webpush.check.mjs` — offline crypto check (`npm run test:server`).

## Deploy the function

Dependencies are not installed by the runtime, so the zip bundles
`@neon/realtime/server` plus its deps from the repo-root `node_modules`:

```sh
npm run deploy:fn:build   # writes server/function/function.zip(.b64)
```

Then deploy with the Neon MCP `deploy_function` tool: slug `api`, runtime
`nodejs24`, `zip` = contents of `function.zip.b64`, and `environment` as a
JSON map with these names:

| Variable | Kind | Notes |
| --- | --- | --- |
| `NEON_REALTIME_SECRET` | secret | From Neon `get_realtime_secret`; used to seal live queries |
| `VAPID_PRIVATE_KEY` | secret | Web Push private key (base64url raw P-256 scalar) |
| `VAPID_PUBLIC_KEY` | plain | Matching public key (also shipped in the frontend) |
| `VAPID_SUBJECT` | plain | `mailto:` contact for push services |
| `OWNER_EMAIL` | plain | The only account allowed to read reports/errors and export backups |
| `STORAGE_ACCESS_KEY_ID` | secret | Neon storage credential token id (S3 access key) |
| `STORAGE_SECRET_KEY` | secret | Neon storage credential secret |
| `STORAGE_ENDPOINT` | plain | From `get_storage` (path-style S3 endpoint) |
| `STORAGE_REGION` | plain | e.g. `eu-central-1` |
| `STORAGE_BUCKET` | plain | Private bucket, default `2gist-media` |

`DATABASE_URL` is injected by the Function runtime. Verify a deploy with
`GET /health` (expect `db: true`) and `node scripts/smoke-api.mjs`.

## Apply the schema

`schema.sql` assumes Better Auth's tables exist (Managed Auth creates them).
Apply the whole file when provisioning a fresh branch, e.g. through the Neon
MCP `run_sql_transaction` or `psql "$DATABASE_URL" -f server/schema.sql`.
It is idempotent: tables use `IF NOT EXISTS`, functions `CREATE OR REPLACE`.

## Endpoints

All `/api/*` routes require a Neon Auth bearer token except
`POST /api/client-errors` (anonymous, capped) and `GET /health`.

- `GET /api/me`, `PATCH /api/profile`, `POST /api/me/heartbeat`
- `GET /api/conversations`, `POST /api/conversations/direct|group`
- `GET|POST /api/conversations/:id/messages`, `GET .../members`,
  `POST .../read`, `GET|POST .../typing`
- `PATCH|DELETE /api/messages/:id`, `POST /api/messages/:id/reactions`
- `GET /api/search/users?q=`, `GET /api/search/messages?q=`
- `GET|POST /api/blocks`, `DELETE /api/blocks/:userId`
- `POST /api/reports`, `GET|PATCH /api/reports` (owner only)
- `POST /api/conversations/:id/media?kind=image|audio` (raw body upload),
  `GET /api/media/:key` (membership-checked download)
- `POST|DELETE /api/push/subscribe`, `POST /api/push/test`
- `GET /api/client-errors` (owner only), `GET /api/admin/export` (owner only)
- `POST /api/live/seal` — seals a live query scoped to the caller
- `GET /api/events` — SSE: typing, presence, reaction hints

## Authorization rules

- Profiles: readable by signed-in users, writable by self only.
- Conversations: members only. Title/membership changes: group owner only.
- Messages: members only; insert as self; edit/delete own only.
  Blocked senders are filtered from fetches/search and cannot send in DMs.
- Reactions: members of the message's room; insert/delete own only.
- Rate limits (DB-count based, per user): messages 30/min + 300/hr,
  reactions 60/min, conversation creates 30/hr, reports 10/hr, blocks 30/hr.

## Backups

Two paths:

1. `GET /api/admin/export` (owner token) — full JSON dump on demand.
2. Nightly GitHub Action (`.github/workflows/backup.yml`) running
   `scripts/backup.mjs`. Inactive until the `DATABASE_URL` repository
   secret is set (repo Settings → Secrets → Actions). Backups are kept as
   workflow artifacts for 30 days; the script also prunes client errors
   older than 30 days after each export.

Neon branch point-in-time restore is the safety net for short windows;
treat the exports as the durable copy.

## Local development

Create `.env.local` (gitignored) in the repo root:

```sh
VITE_NEON_AUTH_URL=https://<branch>.neonauth.<region>.aws.neon.tech/neondb/auth
VITE_API_BASE_URL=https://<branch>-api.compute.<region>.aws.neon.tech
VITE_NEON_REALTIME_URL=https://<branch>.rt.<region>.aws.neon.tech/
npm run dev
```

Single-writer note: message bodies are stored readable server-side.
Ephemeral (auto-delete) rooms are intentionally not implemented yet;
do not market end-to-end encryption until a real E2EE redesign ships.
