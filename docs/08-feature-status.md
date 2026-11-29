# 08 — Feature Status

Legend: **Tested** = automated tests pass locally (API integration tests and/or browser journeys). **Run** = additionally exercised by hand in a browser or container. Nothing here has been verified in a staging or production environment: **none exists yet**. Payments are out of scope and not built.

| Area | Feature | State |
|---|---|---|
| Accounts | Email one-time-code sign-up/sign-in, sessions, logout, device list, revoke | Tested, Run |
| Accounts | Email change (verify new address, expiring single-use code, notice to old address, other sessions signed out) | Tested (API), Run |
| Accounts | Export (JSON, schema v1) and deletion (fresh sign-in + typed confirmation) with documented retention | Tested (API + browser) |
| Profile | Identity, Soundprint (artists, moods, intent, anthem + validated music link), privacy toggles (discoverable, accept messages) | Tested, Run |
| Discover | Ranked people (explainable), filters, follow, saved drops, blocked/suspended exclusion | Tested |
| Circles | Join/leave, computed member counts, **posting** (music reference or note), chronological feed with cursor pagination, post detail, edit/delete by owner, save, report, members-only Circles | Tested, Run |
| Mix Drop | Weekly edition per member (Fri 18:00 WAT), persisted, idempotent, explained items, history, starter fallback, notification + optional email | Tested (API + browser), Run |
| Notifications | In-app list, unread counts, read/read-all, per-category preferences, dedupe, self/block/suspension rules, retention, optional email via outbox | Tested, Run |
| Messaging | 1:1 text conversations, unread counts, history pagination, idempotent send, rate limits, block behaviour, report-to-moderation, polling UI | Tested, Run |
| Gigs | Post, apply, shortlist/accept/decline, withdraw, close/fill, notifications | Tested |
| Bookings | Inquiry, inbox (sent/received), accept/decline/cancel, notifications | Tested |
| Safety | Reports for user/gig/booking/post/message, block, suspend, priority + filters, mandatory reasons, decisions, user notifications, appeals (once per decision, 30-day window), overturn reverses the action, audit log | Tested, Run |
| Staff | TOTP MFA (enrol, verify, recovery codes), required for all staff routes in production, conflict-of-interest block, CLI provisioning/revocation | Tested (API + browser) |
| Music | Provider-allow-listed external links with strict URL validation; link-out only | Tested |
| Platform | Security headers + nonce CSP, CSRF origin checks, internal-key gate, DB-backed rate limits, fail-closed production config, demo data off by default | Tested |
| Operations | Dockerfiles (API/worker, web), production compose example (internal network, Caddy TLS), `/health` + `/ready`, graceful shutdown, DB TLS option, destructive-migration guard, worker, on-demand job CLI | Images built and a full stack run locally with an HTTPS smoke test; **not deployed anywhere** |
| Quality | ESLint (0 errors), typecheck, 173 API tests, 19 browser tests (axe WCAG 2.2 AA scan of 20 pages × 2 viewport sizes, keyboard/focus checks), production dependency audit | Run locally; CI workflow written and YAML-validated but **not executed on GitHub** |

## What works end to end for a real member
Create an account → build a Soundprint → get a first Mix Drop → follow people → join Circles → post music → get notified → message members → send/answer booking inquiries → post and apply to gigs → report or block → appeal a decision → change email → export or delete their data.

## Not built (by design for this release)
Payments of any kind, audio streaming/previews/embeds, file/image uploads, voice/video, end-to-end encryption, comments/reactions on posts (saves only), search, push/mobile notifications, invite/approval flows for private Circles, Circle creation by members, staff-management UI, WebAuthn/passkeys.
