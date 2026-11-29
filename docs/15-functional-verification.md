# 15 · Functional verification

Evidence comes from real runs against the real app and an isolated Postgres test database (`mixmatch_test`); nothing here is mocked output.

## Commands and results (2026-10-27)
| Command | Result |
|---|---|
| `pnpm typecheck` | pass |
| `pnpm lint` | 0 errors, 18 warnings |
| `pnpm --filter @mixmatch/api test` | 173 passed |
| `npx playwright test` | all journeys pass (see final run below) |
| production builds (`contracts`, `api`, `web`; web needs `API_URL`, `INTERNAL_PROXY_KEY`) | pass |
| `pnpm audit --prod --audit-level=high` | clean |

## Coverage
Journeys A–F (registration/Soundprint/follow/Circle/post; booking and gigs; messaging, blocking, three-account isolation; report → decision → appeal, export, deletion; security denials; Mix Drop idempotence and email retry), `journeys.spec.ts` (sign-in, redirects, onboarding, follow/join/save persistence, booking, gigs, blocking, reporting with staff MFA, settings, CSP/proxy allow-list, mobile nav), `h-accessibility.spec.ts` (axe WCAG 2.2 AA serious/critical scan of every route at 1440, 1280, 768, 375, 320 plus horizontal-overflow check; dialog focus trap/Escape/restore), and the new `i-audit.spec.ts` (no console errors/page errors/5xx across member pages; account menu keyboard navigation).

## Defects found and fixed
1. Two high production-dependency advisories (multer, body-parser) → overrides.
2. Journey F date-coupled failure → computed dates.
3. Lint failure from a reference to an undefined Next ESLint rule in the logo component → removed.
4. `brand/tools` scripts tripped Node-global lint → ignored in lint config.
5. Account menu lacked arrow-key navigation → added.

## Local run check (2026-11-29)
Ran the dev stack (Postgres, Mailpit, API, worker, web) and walked it by hand: email-code sign-in, five-step onboarding, follow (persists after reload), join Circle, post a track (persists after reload), Mix Drop, booking dialog open/close (not submitted), gigs, notifications, messages, settings. Multi-account flows were covered by the automated journeys, not by hand. Results: 20/20 browser tests, 173 API tests, typecheck clean, lint 0 errors.

Fixed during this run: demo gigs had text-only dates and never expired (`seed-demo.ts` now sets relative `event_date`); onboarding labelled step 4 of 5 "Last one"; Journey F had a second date-coupled assertion (history link matched "October").

## Not verified
Real email delivery (SMTP) and any production hosting config; screen readers; Safari/Firefox (Chromium only); the planned page redesigns (see docs/14).
