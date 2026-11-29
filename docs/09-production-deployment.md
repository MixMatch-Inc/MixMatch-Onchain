# 09 — Production Deployment

Status: the artifacts below were built and exercised **locally** (Docker images, a full compose stack with Caddy TLS, an HTTPS sign-up smoke test, backup/restore). **Nothing has been deployed to a staging or production environment.**

## Topology
```
Internet ─443─▶ Caddy (TLS, X-Forwarded-For) ─▶ web (Next.js, :3000) ─x-internal-key─▶ api (NestJS, :4000) ─▶ PostgreSQL
                                                                                         worker (same image) ─────────┘
```
Only the reverse proxy is public. The API rejects any request without the shared internal key (except `/health` and `/ready`), so it is safe only behind the web tier; keep it on a private network. The worker has no inbound port.

## Artifacts
| File | Purpose |
|---|---|
| `deploy/api.Dockerfile` | API **and** worker image (`node dist/src/main.js` / `node dist/src/worker.js`; one-off: `dist/scripts/{migrate,seed-launch,run-job,make-staff,revoke-staff}.js`). Non-root, healthcheck. |
| `deploy/web.Dockerfile` | Next.js standalone image. Non-root, healthcheck on `/healthz`. |
| `deploy/docker-compose.prod.yml` | Example stack: Postgres (not published), one-shot `migrate`, `api`, `worker`, `web`, `caddy`. |
| `deploy/Caddyfile` | TLS termination + reverse proxy. |
| `.env.production.example` | Template. Never commit a filled copy. |

Run the example: `docker compose --env-file .env.production -f deploy/docker-compose.prod.yml up -d --build`.

## Environment variables
**Mandatory in production** (the API and worker refuse to start otherwise):

| Variable | Rule |
|---|---|
| `DATABASE_URL` | No default in production. |
| `DATABASE_SSL` | `disable` \| `require` \| `verify-full`. Must be set explicitly. Use `verify-full` (plus `DATABASE_CA` if needed) for managed databases; `disable` only on a private network. |
| `AUTH_SECRET` | ≥ 32 random characters. Keys the HMAC of sign-in codes and derives the staff-TOTP encryption key. **Rotating it invalidates pending codes and enrolled staff TOTP secrets.** |
| `WEB_ORIGIN` | `https://…` (comma-separated allow-list for the CSRF origin check). |
| `INTERNAL_PROXY_KEY` | ≥ 24 random characters, identical on web and API. |
| SMTP: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Needed for sign-in codes. See doc 10. |

Optional: `EMAIL_NOTIFICATIONS=true` (queue notification emails), `DEMO_DATA` (**leave unset in production**; it defaults to off and `seed:demo` refuses to run), `STAFF_MFA_REQUIRED` (cannot be disabled in production), `API_HOST`/`API_PORT`, `WORKER_INTERVAL_MS`.
Web: `API_URL` and `INTERNAL_PROXY_KEY` (both mandatory in production).

## Database
- **Provision**: managed PostgreSQL 16 with TLS is recommended (then delete the `postgres` service from the compose example). Create a database and a dedicated role with ownership of it.
- **Migrate**: the `migrate` one-shot runs `node dist/scripts/migrate.js` then `seed-launch.js` (cities, artist catalogue, launch Circles; idempotent). Migrations are transactional per file, applied in order, and tracked in `public.schema_migrations`. **In production the runner refuses any migration containing `DROP TABLE/SCHEMA/COLUMN`, `TRUNCATE` or `DELETE FROM` unless the file carries a `-- destructive-ok` marker** (comments are ignored when judging). Migrations 001–002 are marked because they predate release.
- **Backup** (verified locally): `pg_dump -Fc --no-owner "$DATABASE_URL" > mixmatch-$(date +%F).dump`. Schedule it daily and copy off-host; encrypt at rest; test restores.
- **Restore** (verified locally): create an empty database, `pg_restore --no-owner --exit-on-error -d <db> mixmatch.dump`, then run `migrate` (a no-op if current). A verified local drill restored identical row counts. Backups contain personal data: apply the same access controls as production. Deleting an account does **not** erase it from existing backups.
- Do not run `seed:demo` against any database that holds real users' data.

## Staff access
Staff are provisioned **only** by an operator on the host: `node dist/scripts/make-staff.js you@example.com` (the person must have signed in once). Revoke with `revoke-staff.js you@example.com`; clear a lost authenticator with `revoke-staff.js you@example.com --reset-mfa`. There is no staff-registration route, and profile APIs reject role fields. In production every staff route requires a TOTP-verified session (12 h) in addition to the staff flag; recovery codes are single-use. Operators should hold staff accounts on dedicated email addresses. Staff access should not be called production-ready until these steps have been exercised in your real environment.

## Health and shutdown
`GET /health` (liveness) and `GET /ready` (database check) on the API; `GET /healthz` on web. The API and worker handle `SIGTERM` (finish in-flight work, close the pool, exit 0 — verified in containers).

## Checklist before real users
TLS and HSTS behind your real domain; `DATABASE_SSL=verify-full`; secrets from a secret manager; SMTP provider, SPF/DKIM/DMARC and a delivered test email (doc 10); worker running; backups scheduled and a restore drill; log shipping with retention policy; staff provisioned and MFA enrolled; legal review of Terms and Privacy; a staging deployment with the browser suite pointed at it.
