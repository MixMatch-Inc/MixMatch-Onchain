# 10 — Email and Scheduler Setup

## What sends email
| Mail | Path | Retried? |
|---|---|---|
| Sign-in code, email-change code, "email change requested/changed" notices | Sent inline over SMTP. **Never stored**, because codes must not sit in the database in plaintext. | No automatic retry: the member requests another code. A failure writes an `email_send_failed` audit event (no address, no code). |
| Notification emails (opt-in per category; moderation notices always) when `EMAIL_NOTIFICATIONS=true` | Queued in `notifications.email_outbox`, sent by the worker. | **Yes**: exponential backoff (2, 4, 8 … up to 6 h), 8 attempts, then marked given-up. Every attempt, `last_error` and backlog is visible in the database and at `GET /v1/admin/ops` (staff). |

## Configure SMTP
Any transactional provider that offers SMTP works (Resend, Postmark, Amazon SES, SendGrid, Mailgun…). Set `SMTP_HOST`, `SMTP_PORT` (587 STARTTLS or 465 TLS), `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM="MixMatch <no-reply@your-domain>"`. Credentials belong in environment configuration or a secret manager, never in the repository. **This adapter has only been tested against Mailpit, not a real provider.**

## Make mail deliverable (SPF, DKIM, DMARC)
Do this at your DNS host for the sending domain; the provider's dashboard gives exact values.
1. **SPF** — a TXT record on the domain authorising the provider, e.g. `v=spf1 include:<provider-spf-domain> -all`.
2. **DKIM** — add the provider's CNAME/TXT records so messages are signed.
3. **DMARC** — start with monitoring: TXT `_dmarc.your-domain` = `v=DMARC1; p=none; rua=mailto:dmarc@your-domain`; move to `quarantine` then `reject` once reports are clean.
4. Send yourself a test sign-in and check headers show SPF/DKIM/DMARC `pass`. Use a real reply-to/abuse mailbox.

## The worker (scheduler)
`node dist/src/worker.js` (compose service `worker`; locally `pnpm --filter @mixmatch/api worker`). It ticks every `WORKER_INTERVAL_MS` (default 30 s) and on each tick, under a Postgres advisory lock (so several workers are safe):
1. runs due background tasks (Circle-activity notifications; retried with backoff, 6 attempts);
2. generates this week's **Mix Drop** for members who lack one (idempotent per member per week);
3. delivers undelivered Mix Drop notifications (6 attempts);
4. sends due queued emails;
5. applies **retention**: notifications > 90 d, sent outbox rows > 30 d, expired login/email-change codes, rate-limit counters, old sessions, finished tasks > 14 d, audit events > 365 d, resolved reports > 365 d.

Without a running worker: no Mix Drops after each member's first one, no notification emails, no Circle-activity notifications, and no retention.

### Schedule policy
Releases are **Friday 18:00 West Africa Time (UTC+1, no DST)**. A member's edition for the week starting that Friday is created on the first tick at or after the release time; the unique key `(member, release date)` makes repeats harmless. Time zone is fixed to WAT for this release.

## Run jobs on demand (development, testing, operations)
Not exposed over HTTP. From the API directory:
```bash
pnpm job tick                                            # one scheduler tick now
pnpm job mixdrop                                         # generate + deliver this week's drops
pnpm job mixdrop --now=2026-10-23T17:30:00Z --handle=ada # a specific instant / one member
```
In containers: `node dist/scripts/run-job.js tick`. Mailpit (`http://localhost:8026`) shows development email. To simulate a mail outage, run a tick with `SMTP_PORT=1`; the outbox row records the failure and the next tick after its backoff delivers it (this exact scenario is Journey F in the browser suite).
