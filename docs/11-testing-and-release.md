# 11 — Testing and Release

## Commands
```bash
docker compose up -d postgres mailpit        # once; test DB: docker compose exec postgres psql -U mixmatch -c "create database mixmatch_test"
pnpm install --frozen-lockfile
pnpm lint                                    # ESLint: 0 errors (18 warnings, all unused fixtures in tests)
pnpm typecheck
pnpm test                                    # API: Jest + supertest against a real PostgreSQL (mixmatch_test)
pnpm e2e                                     # Playwright: builds web, starts API+web on :3100/:4100, uses Mailpit; needs `npx playwright install chromium`
pnpm audit --prod --audit-level=high
```
The browser suite uses its **own database (`mixmatch_test`) and ports**, resets real-user rows in global setup, and never touches the development database.

## What is covered (counts at the time of writing)
**API — 173 tests in 14 suites**: security baseline and fail-closed production config; authentication (OTP expiry, replay, attempt/rate limits, enumeration, sessions, idle/absolute expiry, revocation); ownership and persistence; bookings; gigs and the application state machine; music-link validation; Circle posts (permissions, pagination, duplicate/flood protection, members-only isolation across feed/detail/save/report/Discover/Mix Drop); notifications (dedupe, preferences, blocks, email outbox retry/give-up, task retry, retention); messaging (3-account isolation, blocking, idempotent send, rate limits, XSS-as-text, report→remove→appeal→overturn); Mix Drop (WAT schedule, idempotency, history, fallback, delivery retry, advisory lock); email change; export content and exclusions; deletion and retention; staff MFA (TOTP, replay, recovery codes, expiry), moderation queue, decisions and appeals; a route-by-route authorization matrix; migrations (apply on an empty database, idempotent, destructive-statement guard).

**Browser — 19 tests**: Journeys **A** (new member → Soundprint → follow → join → post → persists after refresh and a fresh session), **B** (creator profile, booking inbox, gig post/apply/review, notifications), **C** (messaging, unread, notifications, blocking, third-party lockout), **D** (report → staff with MFA → decision → notification → appeal → resolution → export → deletion), **E** (cross-account, non-member, non-staff and blocked attempts all denied, no leaks), **F** (Mix Drop job twice, simulated mail outage and retry, no duplicates); regression journeys from earlier milestones; an axe (WCAG 2.2 A/AA tags) scan of 20 pages at desktop and 375 px with horizontal-overflow checks; keyboard/dialog-focus checks; a mobile-viewport journey.

Automated accessibility checks do not prove WCAG conformance. They were supplemented by manual keyboard checks and visual review (doc 05) but **no assistive-technology (screen reader) testing** has been done.

## Browser journeys vs the brief
The six required journeys are implemented as above. Journey A's persistence check uses a second browser context signed in via a fresh email code. Journey F triggers the generation job through the documented CLI (`scripts/run-job.ts`) rather than the long-running worker, and simulates delivery failure by pointing SMTP at an unreachable port.

## CI (`.github/workflows/ci.yml`)
`verify`: lockfile-frozen install, lint, typecheck, API tests (includes migration validation), production builds of contracts/API/web, `pnpm audit --prod`. `e2e`: Postgres + Mailpit services, Playwright with Chromium. `docker`: builds both images. **The workflow has been validated as YAML and every command in it has been run locally, but it has not yet run on GitHub.** Expect to adjust it on first run.

## Release checklist
1. CI green on the release commit (all three jobs).
2. Staging deployment from the compose example; point `pnpm e2e` at it (`baseURL`/DB changes needed: the current suite assumes a local stack).
3. Mail provider verified (doc 10), worker running, backup + restore drill, staff MFA enrolled.
4. Legal review of Terms/Privacy; data-protection assessment.
5. Run `pnpm audit --prod`; review new advisories.
6. Smoke test by hand: sign up, post, message, booking, export/delete.
