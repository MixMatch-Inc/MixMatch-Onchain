# 07 — Implementation Plan (milestone 3: complete non-payment features)

Baseline recorded 2026-10-22 before any change: `develop`, 99 uncommitted files from milestones 1–2 (left untouched), typecheck clean, **84 API tests pass**, **11 browser journeys pass**, `pnpm audit --prod` clean. Pre-existing gaps: no linter, no Dockerfiles, no scheduler/worker, browser tests not in CI, staff accounts have no MFA, email-change/appeals/messaging/notifications/Circle posting absent. No pre-existing test failures.

Out of scope and **not built**: payments of any kind (Stellar, wallets, checkout, escrow, payment tables or UI), audio streaming, attachments, calls, end-to-end encryption.

## Reuse decisions (from inspecting the schema)
- Circle posts **extend `circles.drops`** (already the "drop" entity with saves and reports) instead of a parallel table: add `created_at`, `edited_at`, `deleted_at`, link/provider/kind columns.
- Moderation extends `moderation.reports` (new target types `post`, `message`; snapshot column) and adds `decisions`, `appeals`.
- Background work: one **worker process** (`apps/api/src/worker.ts`) using Postgres advisory locks and unique constraints for idempotency. No Redis.
- Email: existing `Mailer` abstraction plus a Postgres **outbox** for retryable, non-sensitive mail (sign-in and verification codes are sent inline and never stored in plaintext).
- Staff MFA: TOTP via the `otpauth` library (RFC 6238); secret encrypted at rest with AES-256-GCM (Node `crypto`).

## Stages, dependencies, acceptance
| Stage | Scope | Depends on | Accepted when |
|---|---|---|---|
| 1 | Music-reference model + validation; Circle posts (create/list/paginate/detail/edit/delete/report, members-only Circles); Mix Drop generation, persistence, history, fallback | migration 003, contracts | API tests: permissions, private Circle isolation, pagination, idempotent generation; UI pages |
| 2 | Notifications (list, unread, read/all, prefs, dedupe, no self-notify, block-aware, retention, email via outbox); private messaging (membership, blocking, reports, polling UI) | 1 (events) | API tests incl. 3-account isolation; UI |
| 3 | Email change; complete export; deletion with documented retention | 2 (notifications, messages) | tests: expiry/replay/uniqueness; export parses and excludes others' data; deletion cascades |
| 4 | Moderation: queue filters/priority, mandatory reasons, decisions, appeals, user notifications, audit; staff TOTP MFA | 2 | tests: only subject appeals, one appeal per decision; staff guard + MFA |
| 5 | Production readiness: Dockerfiles, compose example, health/readiness, graceful shutdown, DB TLS option, migration safety guard, worker, email provider docs | 1–4 | images build; prod config tests |
| 6 | Tests, lint, CI (lint, typecheck, API, migrations, e2e, builds, audit) | all | local run of every CI command passes |
| 7 | Browser journeys A–F; visual + keyboard + automated a11y review at desktop/mobile; fix defects | all | journeys pass; defects fixed |
| 8 | Docs 08–12, README | all | statements match verified behaviour |

Each stage ends with its relevant test run; regressions are fixed before continuing.
