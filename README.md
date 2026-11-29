# MixMatch

Find your people. Find your sound. Find your next opportunity: music discovery, community and creator opportunity for Nigeria's music scene.
**Soundprint** (identity) · **Discover** · **Circles** · **Mix Drop** · **Gigs & bookings** · **Messages**.
Payments are out of scope and not built; audio is link-out only.

Status: **feature-complete for a private beta of the non-payment product, verified locally; never deployed.** See [docs/08-feature-status.md](docs/08-feature-status.md) and [docs/12-known-limitations.md](docs/12-known-limitations.md).

## Run it locally
Requirements: Node 22, pnpm 10, Docker.
```bash
pnpm install
docker compose up -d postgres mailpit            # Postgres :5439, Mailpit UI http://localhost:8026 (sign-in codes land here)
docker compose exec postgres psql -U mixmatch -c "create database mixmatch_test"   # once, for tests
cd apps/api
pnpm migrate && pnpm seed:launch                 # schema + real launch content (cities, artists, Circles)
pnpm seed:demo                                   # OPTIONAL fictional people/gigs for development (refuses in production)
pnpm dev                                         # API :4000        (terminal 1)
pnpm worker                                      # scheduler        (terminal 2: Mix Drops, notification email, retention)
cd ../.. && pnpm dev:web                         # web :3000        (terminal 3)
```
Development defaults need no `.env`. To become staff: sign in once, then `pnpm --filter @mixmatch/api make-staff you@example.com` (enrol TOTP at `/admin/reports`; locally MFA is optional unless `STAFF_MFA_REQUIRED=true`). Generate a Mix Drop on demand: `pnpm --filter @mixmatch/api job mixdrop`.

## Test
```bash
pnpm lint && pnpm typecheck
pnpm test          # 173 API tests, real PostgreSQL
pnpm e2e           # 19 browser tests (journeys A–F, a11y, keyboard, mobile); needs `npx playwright install chromium`
```
Details and release checklist: [docs/11-testing-and-release.md](docs/11-testing-and-release.md).

## Deploy
`deploy/` holds Dockerfiles for the API/worker and web, a production compose example (internal network, Caddy TLS, no published database port) and a Caddyfile; `.env.production.example` lists every setting. Mandatory production settings (the API refuses to start without them): `DATABASE_URL`, `DATABASE_SSL`, `AUTH_SECRET`, `WEB_ORIGIN`, `INTERNAL_PROXY_KEY`, SMTP settings. Guide: [docs/09-production-deployment.md](docs/09-production-deployment.md); email, DNS and the worker: [docs/10-email-and-scheduler-setup.md](docs/10-email-and-scheduler-setup.md).

## Real data vs demo data
Fictional people, drops and gigs are tagged `kind='demo'`, labelled **Demo**, and served only when `DEMO_DATA=true` (default **off** in production). The demo seed refuses to run in production and the web app has no fallback data.

## Layout
`apps/web` Next.js · `apps/api` NestJS + PostgreSQL (+ worker, CLI jobs) · `packages/contracts` shared types, scoring, music-link validation, seed · `e2e/` Playwright · `deploy/` containers · `docs/`

## Docs
[Research](docs/01-research.md) · [Product](docs/02-product.md) · [Architecture](docs/03-architecture.md) · [Design system](docs/04-design-system.md) · [Design review](docs/05-design-review.md) · [Security review](docs/06-security-review.md) · [Implementation plan](docs/07-implementation-plan.md) · [Feature status](docs/08-feature-status.md) · [Production deployment](docs/09-production-deployment.md) · [Email & scheduler](docs/10-email-and-scheduler-setup.md) · [Testing & release](docs/11-testing-and-release.md) · [Known limitations](docs/12-known-limitations.md)
