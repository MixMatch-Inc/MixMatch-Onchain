# 03 — Technical Architecture, Data Model, Roadmap

_Status: reflects the code as of milestone 2 (2026-10-22). "Implemented" means covered by automated tests; see the end for what is not built._

## Stack
- **apps/web** Next.js 15 (App Router, server-rendered, no UI kit). Server components fetch from the API with the visitor's cookie; browser code talks only to a same-origin gateway (`/api/*`).
- **apps/api** NestJS 11 + PostgreSQL 16 (`pg`, hand-written SQL migrations). Modular monolith.
- **packages/contracts** shared types, the explainable compatibility function, gig state machine, and the **seed data used only by seed scripts and tests**.
- Postgres in Docker (loopback), Mailpit for development email. Redis is not used: rate limits are in Postgres.

## Request path and trust boundaries
```
Browser ──(same origin, cookie)──▶ Next.js  ──(x-internal-key, x-client-ip)──▶ NestJS ──▶ PostgreSQL
                                   /api/* allow-list gateway                    internal gate, Origin + JSON guard, session middleware
```
- The browser never learns the API address or the internal key. In production the API rejects any request without the key (except `/health`) and only then trusts the forwarded client IP.
- State-changing requests must carry an allow-listed `Origin` and `application/json`.
- The API binds to `127.0.0.1`; only the web tier should reach it.

## Authentication & sessions (implemented)
Email one-time code (6 digits, 10 min, single use, HMAC-hashed at rest, attempt- and rate-limited), server-side opaque sessions in an `HttpOnly; SameSite=Lax` cookie (`__Host-` + `Secure` in production), idle 7 d / absolute 30 d, revocable per device. Details and research: [06-security-review.md](06-security-review.md).

## Data model
| Schema | Tables | Notes |
|---|---|---|
| `identity` | `accounts` (private: email, consent, `is_staff`, `disabled_at`), `users` (public profile) | One profile per account (`account_id`, unique). `kind` = `real` \| `demo`; `status` = `active` \| `suspended`; `discoverable`. A check constraint requires real users to have an account. |
| `soundprint` | `artists` (catalogue), `prints` | Scenes are **derived server-side** from the artist catalogue. |
| `geo` | `cities` | |
| `circles` | `circles`, `members`, `drops` | Member counts are computed. `lead`, `next_event`, `demo_members`, `demo_saves` exist only for demo content. |
| `social` | `follows`, `saved_drops`, `blocks` | |
| `opps` | `opportunities`, `applications` | Applications are unique per (gig, applicant); status machine enforced in the API and by a CHECK. |
| `bookings` | `requests` | One pending request per (requester, recipient) via a partial unique index; `no_self_booking` check. |
| `auth` | `login_codes`, `sessions`, `rate_limits`, `audit_events` | Codes are HMACs; sessions store a SHA-256 of the token. |
| `moderation` | `reports` | One open report per (reporter, target). |

**Seed vs real data.** `seed:launch` loads cities, artist catalogue and the five launch Circles (no fictional members, events or counts) and is production-safe. `seed:demo` adds fictional people, drops and gigs (`kind='demo'`) and refuses to run in production. The API serves demo rows only when `DEMO_DATA=true` (default off in production); every demo item is labelled "Demo" in the UI.

## API surface (v1)
- **Public/optional session:** `GET cities, artists, people[/:handle], circles[/:slug], drops, opportunities`, `GET auth/session`.
- **Auth:** `POST auth/request-code`, `POST auth/verify`, `POST auth/logout`, `GET auth/sessions`, `DELETE auth/sessions/:id`, `POST auth/sessions/revoke-others`.
- **Me:** `GET /me`, `POST /me/profile`, `PATCH /me/profile`, `PUT /me/soundprint`, `GET /me/export`, `DELETE /me` (recent sign-in + typed confirmation).
- **Social:** follows, Circle membership, saved drops, blocks (`PUT/DELETE` + `GET /me/*`); `GET /discover` ranks against the session's Soundprint.
- **Bookings:** `POST /booking-requests`, `GET ?box=sent|received`, `POST :id/respond`, `POST :id/cancel`.
- **Gigs:** `POST /opportunities`, `POST :id/status`, `POST :id/applications`, `GET :id/applications` (poster), `POST /applications/:id/status`, `POST /applications/:id/withdraw`, `GET /me/applications`.
- **Moderation:** `POST /reports`; staff: `GET /admin/reports`, `POST /admin/reports/:id/resolve` (`dismiss`, `suspend_user`, `reinstate_user`, `close_gig`).

## Test strategy
- **API (Jest + supertest, real Postgres `mixmatch_test`):** 84 tests across security baseline, auth/session, ownership and persistence, bookings, gigs, moderation/blocking, demo separation.
- **Browser (Playwright, production web build + API + Mailpit, own ports and DB):** 11 journeys (sign-in and redirects, onboarding and persistence, follow/join/save across a fresh browser context, booking accept flow between two users, gig apply→shortlist→accept, block/unblock, report→staff suspend, settings/export/delete, CSP and gateway checks, mobile viewport).
- CI runs typecheck, API tests and the web build. Browser journeys run locally (`pnpm e2e`).

## Payments boundary (unchanged)
`payments` does not exist yet. When it does it will be an isolated module behind a `PaymentProvider` interface (Paystack first). Stellar, if used, is a settlement adapter only. **Prerequisite for any money movement: step-up authentication stronger than email-code sign-in** (NIST SP 800-63B).

## Roadmap
- **Done (M1):** research, design system, UI, API skeleton.
- **Done (M2):** accounts, sessions, ownership/persistence, follows/Circles/saves, bookings inbox, gigs applications, reporting/blocking/moderation/privacy, security review, tests.
- **Next (M3):** posting drops into Circles (members only), notifications (email digests for bookings/applications), email-change and recovery contact, moderation appeals, staff tooling UI for provisioning, Mix Drop generation job.
- **M4:** payments design (step-up auth, Paystack, escrow/deposits), legal review, production deployment (Dockerfiles/IaC, TLS, backups, SMTP/DMARC).
- **M5:** audio previews/embeds (policy permitting), native apps, more cities.

## Not built in M2 (honest list)
Drop posting, notifications, in-app messaging, audio, payments, email change, appeals, a staff-management UI, production deployment artefacts, and browser journeys in CI.

---

# Milestone 3 additions

**New modules (all in the NestJS modular monolith):** `Notifier` (+ `Outbox`, `Tasks`), `PostsController` (Circle posts), `MessagesController`, `NotificationsController`, `MixDrops` + `JobRunner` + `worker.ts`, `AccountController` (email change), `StaffMfa`, expanded `ModerationController` (decisions, appeals, ops). Migrations `003` (additive) and `004` (author FK cascade, found by a test) add: `circles.drops` post columns and `circles.circles.visibility`; schemas `notifications`, `messages`, `mixdrop`, `jobs`; `moderation.decisions/appeals`; `auth.staff_totp/recovery_codes/email_changes`.

**Background work without Redis.** `jobs.tasks` (durable, retried), `notifications.email_outbox` (backoff), `mixdrop.editions` (unique per member and week), all driven by one worker process under a Postgres advisory lock; every step is idempotent via unique keys/dedupe keys.

**Visibility is enforced in the data layer.** `Repo.posts()` is the only reader of posts: it joins Circle visibility and membership, author visibility (suspended, blocked in either direction, demo gating) and soft deletion, so feeds, detail, saves, Discover, Mix Drop and reports share one rule.

**Music references** are `{kind, title, artist, url, provider}` validated by `parseMusicLink` (contracts) against a provider allow-list; the server never fetches them.

**Deployment** is described in docs 09–10. Health: `/health`, `/ready`. Production config fails closed (adds `DATABASE_SSL`; staff MFA cannot be disabled).

Updated API surface: `GET/POST /v1/circles/:slug/posts`, `GET/PATCH/DELETE /v1/posts/:id`, `/v1/conversations[/:id[/messages|/read]]`, `/v1/me/notifications*`, `/v1/me/counts`, `/v1/me/notification-preferences*`, `/v1/me/mixdrops[/:week|latest]`, `/v1/me/email/{request,confirm}`, `/v1/me/decisions`, `POST /v1/decisions/:id/appeal`, `/v1/staff/mfa/*`, `/v1/admin/{reports,appeals,ops}`.
