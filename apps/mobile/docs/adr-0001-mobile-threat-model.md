# ADR 0001 — Mobile security posture: certificate pinning and device-integrity checks

- Status: Accepted (decision recorded; implementation deferred)
- Date: 2026-12-17
- Scope: `apps/mobile` (MixMatch Onchain payments app)

## Context

The app authenticates with a long-lived bearer JWT stored in secure storage and
drives a custodial wallet: anyone holding the token can move funds within the
server's policy limits. Issue #1677 asks for certificate pinning and
root/jailbreak integrity checks on a risk basis. Relevant parallel work:

- Token lifetime: a refresh flow with single-flight refresh and 401 retry (#1675).
- Token storage: `expo-secure-store` for sessions (#1658 declares the package).
- Transport: release builds use https-only API URLs; dev builds allow cleartext
  against local servers only.

## Decision

We will **not** implement certificate pinning or device-integrity signals now.
The controls we ship instead are:

1. Short-lived access tokens with rotation (#1675) so a stolen bearer token has
   a bounded window.
2. Secure storage for the session (#1658 dependency) so the token is not in
   plain app data, plus `android.allowBackup: false` (#1651) so it is not
   copied into device backups.
3. https-only networking in release builds.
4. Field-level validation of payment inputs before any request leaves the app.

Revisit pinning or integrity checks when either condition holds:

- Threat intel or abuse reports show token interception or instrumented-client
  abuse against MixMatch specifically, not generic mobile risk.
- The token model stops being short-lived/rotated (for example, if offline
  payments reintroduce long-lived credentials).

## Consequences

- Pinning breakage risk disappears: users behind TLS-inspecting middleboxes
  (some carriers and enterprise networks) keep working.
- No Play Store / App Store integrity-review friction from root-detection
  false positives.
- A determined attacker on a rooted device with the token can still use it
  until it rotates; the bounded lifetime and server-side rate limits are the
  compensating controls.
- Reopening this ADR requires evidence from monitoring: refresh-revoke rates,
  anomalous token use, and device-population reports from support diagnostics
  (#1683 gives us the observable surface for that).
