# 2gist — rebrand, redesign, and backend migration plan

## Status (2026-12-20)

Phase A and Phase B shipped. The backend decision changed mid-flight:
instead of Cloudflare Worker + Durable Objects, the app runs on Neon —
Managed Better Auth (Google + magic link over Brevo SMTP), Neon Functions
API (`server/function/index.mjs`), Neon Realtime live queries for persisted
data, and an SSE stream for typing/presence/reaction hints. Production:
https://2gist.vercel.app. Launch basics (blocks, reports, rate limits, Web
Push, client-error logging, backup export) are live; the nightly backup
workflow still needs the `DATABASE_URL` GitHub secret to activate.
Deferred: media sharing, E2EE, ephemeral rooms. The plan below is kept as
the historical record of decisions and phases.

Decisions locked with the owner:
- Name: **2gist** (primary domain plan `2gist.chat`, `.ng` to verify at registrar)
- Tagline: **Come gist.** Subline: **Your people. Your gist.**
- Design: Direction C "Mint Neo-Bold" skin on Direction A three-column layout
  (mockup: `design-samples/ripple-directions/blended-c-plus-a.html` in the
  design-samples workspace, not this repo)
- Backend: full exit from Supabase to Cloudflare Worker + Durable Objects,
  Neon Postgres, Better Auth (Google + email magic link)
- Copy rules: short human sentences, no em dashes in UI copy, no filler or
  generic SaaS words, every element on screen must do a real job

## Phase A — rebrand + redesign (frontend, Supabase transport kept)
404. Rename: wordmark, metadata, manifest, icons, storage keys.
405. Tokens/type: mint `#E2F5E7`, ink `#0A1F12`, green `#07975A`,
    amber `#FFB300`; Outfit (display/UI) + Space Mono (metadata), self-hosted.
406. Landing: A-layout clarity (section rail, center column, real-content
    right rail), C skin. Remove decorative fiction: no fake live stats,
    no voice-note mock, no tech-logo band. Example room is labeled example.
407. Chat: C system (ink borders, hard shadows, green outgoing bubbles,
    amber stamp pills, pill composer). Functionality and hook contracts
    unchanged; receipts/reactions/typing semantics unchanged.
408. Copy pass over every string: human, concrete, no em dashes.
Acceptance: unit tests pass, lint clean, production build passes,
browser QA (landing + chat, desktop/mobile/night) with zero console errors.

## Phase B — backend migration (scaffolded, needs owner credentials)
409. Neon Postgres: port schema from `supabase/migrations` (tables, indexes,
    constraints). Drop Supabase-specifics: profile auto-create trigger and
    `touch_conversation` trigger become Worker transactions. RLS policies
    become explicit authorization checks in the Worker (tested per endpoint).
410. Better Auth on the Worker: Google OAuth + email OTP (magic link),
    sessions in Neon via the Drizzle adapter. Users are passwordless today,
    so account migration is email + provider identity only; everyone signs
    in once more after cutover.
411. API endpoints (Worker, Hono or fetch router): session bootstrap,
    conversations list (replaces `get_my_conversations`), direct/group
    creation (replaces the other two RPCs), messages list/send/edit/delete,
    reactions toggle, members + mark-read, profile update, user/message
    search (Postgres full-text on the existing terms), presence heartbeat
    replaced by Durable Object presence.
412. Durable Objects live tier: one object per conversation, WebSocket
    hibernation on. Message writes go Worker → Neon → DO broadcast.
    Typing and presence live in the DO only (ephemeral, never persisted).
413. Frontend transport swap: hook internals change (fetch + WebSocket),
    component props and UI behavior stay the same. Supabase client removed.
414. Cutover: data copy (volume is small), DNS/Worker deploy, rollback =
    redeploy previous frontend build against Supabase until sign-off.

Credentials needed from owner to activate Phase B:
- Neon project + `DATABASE_URL`
- Cloudflare account + `wrangler login` (or API token)
- Google OAuth client id/secret (new redirect URIs for the Worker domain)
- Brevo API key + verified sender email for magic-link mail (Brevo account already connected)

Out of scope until after cutover: push notifications, media uploads,
moderation tooling, billing. None of those change with this migration.
