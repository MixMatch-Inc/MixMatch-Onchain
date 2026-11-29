# 06 — Security & Architecture Review (before authentication)

Scope: Next.js frontend and its API routes, NestJS API, PostgreSQL schema, the booking flow, and deployment configuration (compose, env, CI). Method: probing the running system, reading the code, then adding tests that fail on the old behaviour. Date: 2026-10-22.

## Findings and fixes

| # | Severity | Finding (evidence) | Fix | Regression test |
|---|---|---|---|---|
| 1 | Critical | **Anonymous writes.** `POST /v1/booking-requests` needed no login and trusted a client-supplied `from` name. It accepted a **1999** date, a **₦99,999,999** budget and an HTML string. | Authentication required. Requester identity comes only from the session. Future-date window (≤2 years), budget cap, per-account limit (10/day), unknown fields rejected. | `security.spec` "anonymous users cannot create bookings", "rejects past dates and absurd budgets"; `bookings.spec` (identity never client-supplied) |
| 2 | Critical | **Silent fictional fallback.** `apps/web/lib/api.ts` returned seed people/gigs on *any* API error, including in production. | Fallback deleted. Demo people, drops and gigs live in the database tagged `kind='demo'`, are served only when `DEMO_DATA=true` (default **off** in production) and are labelled "Demo" in the UI. `seed:demo` refuses to run when `NODE_ENV=production`. | `security.spec` "disables demo data by default in production", "demo seed script refuses to run in production", "does not serve demo people when demo data is off"; `moderation.spec` demo separation |
| 3 | High | **Rate limiter keyed on the wrong IP and unbounded.** An in-memory `Map` counted the proxy's address, so behind the web tier everyone shared one bucket (5 requests/min *globally*), and the map grew without limit. | Postgres-backed fixed-window counters (`auth.rate_limits`), keyed by account, email, or the client IP forwarded by the trusted web tier (shared-key gate). | `security.spec` "rate limits by the forwarded client IP" |
| 4 | High | **CSRF-able endpoint.** The Next route parsed JSON from a `text/plain` cross-site POST. | API requires an allow-listed `Origin` and `application/json` on every mutation, plus `SameSite=Lax` cookies. | `security.spec` Origin / content-type tests; e2e "security" journey |
| 5 | High | **No security headers; framework disclosure** (`X-Powered-By` on both). | `helmet` on the API; web sets a per-request **nonce CSP**, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS (production), no `X-Powered-By`. | `security.spec` headers; e2e CSP assertions and zero CSP console violations |
| 6 | Medium | **Hard-coded dev DB credentials as a fallback** and no secret validation. | `loadConfig()` fails closed in production: requires `DATABASE_URL`, `AUTH_SECRET` (≥32 chars), `WEB_ORIGIN` (https), `INTERNAL_PROXY_KEY` (≥24 chars). A bug found while testing: `isProd` was evaluated at import time, not at load time; fixed. | `security.spec` "production configuration fails closed" (3 tests) |
| 7 | Medium | **Destructive seed with no guard** (`TRUNCATE ... CASCADE`). | Split into `seed:launch` (idempotent, production-safe) and `seed:demo` (deletes only `kind='demo'` rows; refuses production). | covered by #2 |
| 8 | Medium | **User-triggerable 500s**: a `%00` in a URL reached Postgres; an oversize body returned 500 instead of 413. Both were found by the new tests. | Error filter maps body-parser and Postgres input errors to 4xx and never returns internals. | `security.spec` "caps request body size", "never leaks internals" |
| 9 | Medium | **Network exposure:** Postgres published without an explicit loopback bind. | `127.0.0.1:` bindings for Postgres and Mailpit; compose marked dev-only. | n/a (config) |
| 10 | Medium | **Dependencies:** `pnpm audit --prod` reported 20 advisories (9 high: multer, postcss, qs, body-parser, `@nestjs/core`, Playwright). | Upgraded NestJS 10→11 (83 tests unchanged and green), upgraded Playwright, `pnpm.overrides` for multer/qs/body-parser/postcss/file-type. **Production audit: no known vulnerabilities.** Two dev-only findings remain (`braces`, `sprintf-js` via Jest). | CI/`pnpm audit` |
| 11 | Low | **Silent throttling:** hitting the resend cooldown or hourly cap sent nothing and told the user nothing. Also the cooldown wrongly blocked a re-sign-in right after a *successful* login (found by the browser journeys). | Explicit `429` for every address equally (no enumeration); cooldown only applies to unused codes. | `auth.spec` cooldown tests |

## Authentication design (and the research behind it)

**Choice: emailed 6-digit one-time code, no passwords, no magic links.**

- Magic links are tied to the browser/device that requested them and break when email opens in a different browser or an in-app webview; some enterprise mail scanners also consume single-use links (Okta docs, MojoAuth and Scalekit comparisons). On Android-heavy mobile traffic that failure mode is common, so codes are the primary path. Codes also allow `autocomplete="one-time-code"` and paste, which supports WCAG 2.2 accessible authentication.
- Best-practice rules applied (OWASP MFA/Authentication cheat sheets as summarised by secondary sources; confirm against the originals): short TTL (**10 min**), **single use**, strict attempt limits (**5 per code**, 10 per email per 15 min, **25 per email per day**, 30 per IP per 15 min), invalidate on success, and a newer code supersedes older ones.
- A 6-digit code has a 1-in-1,000,000 keyspace. The daily per-email cap bounds a patient attacker to ~25 guesses/day (~0.0025%); stored codes are **HMAC-SHA-256 keyed with a server secret**, so a database leak does not allow offline brute force.
- **Sessions:** 256-bit random opaque token (`crypto.randomBytes`), stored only as a SHA-256 hash; cookie `HttpOnly`, `SameSite=Lax`, `Secure` and `__Host-`-prefixed in production (Secure + `Path=/` + no `Domain`); 7-day idle and 30-day absolute expiry enforced server-side; logout, per-device revocation and "sign out other devices" revoke server-side; a recent sign-in (≤15 min) is required to delete an account. No custom cryptography: only Node `crypto` primitives.
- **Anti-enumeration:** `request-code` returns the same `202` for known and unknown addresses; all failures use one message.
- **Recovery:** the account is its email inbox, so recovery *is* signing in with a fresh code; there is no password-reset surface. Lost inbox access is not recoverable by us by design at this stage (no email-change flow yet).
- **Hard constraint for the payments phase:** NIST SP 800-63B states email must not be used as an out-of-band authenticator. Email-code sign-in is acceptable for discovery and community features, but **it is not strong enough to authorise money movement**. Payments need step-up authentication (passkey/TOTP and identity checks) before they ship. Stellar stays out of identity and sign-in.

## Authorization model

- Every identity comes from the session; request bodies carry no user IDs (unknown fields are rejected with 400).
- `AuthGuard` (session), `ProfileGuard` (session + active profile), `StaffGuard` (flag read per request).
- Object-level checks are in the query (`WHERE id=$1 AND handle=$2`), so non-owners get **404**, not 403, and existence is not revealed. Applied to bookings, gig applicants and status changes, sessions, and reports.
- Visibility is enforced in the data layer: suspended, non-discoverable, blocked (either direction) and demo (when disabled) users are excluded from every read path.
- Gig applications follow a server-side state machine (`applied → shortlisted → accepted | declined`; applicant may withdraw while applied/shortlisted); illegal jumps return 409.

## Residual risks and not done

- Web CSP keeps `style-src 'unsafe-inline'` (React inline styles). Scripts are nonce-gated.
- The gateway trusts the **rightmost** `X-Forwarded-For` entry; this assumes a trusted edge that appends it. Verify at deployment.
- No CAPTCHA/bot challenge on code requests (rate limits only); email deliverability (SPF/DKIM/DMARC) and a production SMTP provider are not configured or tested.
- No MFA beyond the email inbox, no email-change flow, no appeals process; staff are provisioned by CLI (`make-staff`), without admin MFA.
- Production Postgres TLS, backups, log retention and PII handling of stored IP/user-agent are not configured. The repo has no Dockerfiles or infrastructure-as-code, so "deployment configuration" reviewed here is env validation, compose and CI only.
- Legal text (Terms, Privacy) is a plain-language draft; NDPA compliance has not been reviewed by counsel.
- The `__Host-` cookie behaviour is asserted from response headers in tests, not exercised over real HTTPS.
- No external penetration test. Timing side channels on sign-in were not measured.

---

# Milestone 3 review notes

Re-reviewed every new endpoint against the same rules (session-derived identity, object-level checks in SQL returning 404 for non-owners, visibility in the data layer) and added a **route-by-route authorization matrix test** (anonymous → 401 on every protected route, members → 403 on every staff route, CSRF origin refused on mutations).

| Finding during M3 | Fix | Guard |
|---|---|---|
| Deleting an account that had posted would have **failed** (FK without cascade) | Migration 004 | `account.spec` deletion test |
| Task retry SQL had a parameter-typing bug (the failure path itself would have crashed) | Explicit casts | `notifications.spec` retry/give-up test |
| Production migration guard matched words in **comments** and blocked a safe migration | Strip comments before checking; guard tested | `migrations.spec` |
| Muted text and a progress bar failed WCAG checks (axe: contrast, progressbar name) | Token and label fixes | `h-accessibility` journey |
| Mobile top bar overflowed with long handles | Responsive fix | mobile overflow checks |
| Sign-in/email codes must not be stored in the outbox in plaintext | Sensitive mail is sent inline only | design + test for audit logs |

New controls: staff TOTP MFA (secrets AES-256-GCM encrypted, replay-protected, recovery codes hashed), mandatory written reasons, conflict-of-interest blocks, appeals by the decision's subject only, `DATABASE_SSL` required in production, destructive-migration guard, container health/readiness. `pnpm audit --prod`: no known vulnerabilities (re-run on release).

Still open: see [12-known-limitations.md](12-known-limitations.md) (no screen-reader testing, no penetration test, email-only member authentication, CSP `style-src 'unsafe-inline'`, trusted `X-Forwarded-For` chain to verify, no staging verification).
