# 12 — Known Limitations and Open Decisions

Honest list as of this release candidate. Items marked **(blocker for public launch)** should be resolved before opening beyond a controlled beta.

## Verification gaps
- **Never deployed.** No staging or production environment has been used. Container images, the compose stack, TLS via Caddy and backup/restore were exercised on one developer machine only.
- **CI has not run on GitHub.** Browser journeys are written for a local stack; running them against a remote environment needs configuration changes.
- Email delivery was tested against Mailpit only (no real provider, no SPF/DKIM/DMARC verification). **(blocker for public launch)**
- No load, soak or penetration testing. No screen-reader testing. Timing side channels in sign-in not measured.
- Test warnings: 18 lint warnings (unused fixtures); Next.js notes its ESLint plugin is not configured.

## Legal and policy (drafts only)
- Terms of Use and Privacy Policy are plain-language **drafts**. They have **not** received legal review, and NDPA/GAID compliance has not been assessed by counsel. **(blocker for public launch)**
- Age: 18+ self-attestation only; no age verification.
- Retention (implemented): notifications 90 d, sent outbox rows 30 d, security audit events 365 d, resolved reports 365 d, sessions 30 d after expiry. Deleting an account removes the profile, posts, messages (the whole conversation, **for both participants**), follows, saves, blocks, bookings, gigs, applications, notifications (including ones about the member), Mix Drops, sessions and audit rows carrying their IP; **retained**: moderation reports about the member (anonymised to `deleted-user`, dismissed if open) and report snapshots for up to 365 days. **Backups are not erased.** Anything a member sent to others by email is outside our control.

## Messaging
- Text only, plain rows in PostgreSQL: **not end-to-end encrypted**, and staff do not browse messages, but infrastructure operators with database access could. Moderators see only a message that someone reports.
- Polling (5 s in a thread, 15 s list, 30 s counters), no typing indicators or read receipts. Blocking hides the conversation from both parties; history returns if unblocked.
- Deleting your account deletes the conversation for the other person too (documented choice; alternatives were anonymising or retaining).

## Circles and Mix Drop
- "Members-only" Circles are open to join by any signed-in member: content is hidden from non-members, but there is **no invite or approval flow** and members cannot create Circles. Circle activity notifications are capped at one per Circle per member per day and 200 recipients per post.
- A member's **first** Mix Drop is generated at Soundprint save with whatever data exists then; real personalisation follows from the next Friday. Without Circle activity the drop is an explicitly labelled starter collection of artists from the member's scenes. Time zone is fixed to WAT.
- No search, comments or reactions on posts (saves only).

## Music
- **Link-out only.** Allowed hosts: Spotify, Apple Music, YouTube, SoundCloud, Audiomack, Boomplay, Bandcamp, TIDAL, Deezer (https only, no credentials, no custom ports). MixMatch does not call any provider API, fetch metadata or artwork, host or stream audio, or generate previews, so there is no SSRF surface and no provider credentials are needed. Playback previews, artwork and metadata need provider agreements/credentials (e.g. Spotify's developer terms restrict how its content and data may be used) and **have not been built**. Links can expire or be removed by the provider; the UI simply shows a normal link.

## Security
- Email-code sign-in is the only factor for members. **This is not strong enough to authorise payments** (NIST SP 800-63B): payments need step-up authentication first.
- No CAPTCHA or device reputation on code requests (DB-backed rate limits only). No passkeys/WebAuthn. Staff use TOTP; recovery codes are single-use; losing both needs operator reset.
- CSP keeps `style-src 'unsafe-inline'` (React inline styles); scripts are nonce-gated.
- The gateway trusts the rightmost `X-Forwarded-For` entry from its own edge; verify your proxy chain.
- Rotating `AUTH_SECRET` invalidates pending codes and staff TOTP enrolment.
- Account recovery is "sign in with your email again": lose the inbox, lose the account (email change requires a recent sign-in).
- Staff provisioning is by CLI on a trusted host. Audit events record identifiers and actions only.

## Product decisions still open
Member-created or invite-only Circles; moderation SLAs and a staff-management UI; richer notification channels (push); which music providers to partner with; city expansion and time-zone policy beyond WAT; monetisation and payments (see the step-up authentication prerequisite).

## Payments
Not built and not stubbed. No payment tables, settings, routes or UI exist; the architecture leaves a clean boundary for a future `payments` module.
