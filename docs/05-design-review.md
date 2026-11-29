# 05 — Design Review (first build)

Method: ran the app (Next dev + NestJS + Postgres), inspected landing, onboarding, Discover, Soundprint, Circles, Circle, creator profile at 1440px and 375px, plus DOM measurements (overflow, element hit-testing).

## Fixed in this pass
| # | Defect | Cause | Fix | Re-inspected |
|---|---|---|---|---|
| 1 | Circle band text hidden under stretched artwork (desktop & mobile) | `.cover-band .art` matched the small avatar art inside the band; avatars stretched to fill it | Direct-child selector `.cover-band > .art` | Yes, mobile + desktop |
| 2 | Mobile horizontal scroll; bottom nav showed 3 of 5 tabs | Chip rows (`overflow-x`) inside grid items without `min-width:0` | `min-width:0` on grid children; chips `nowrap` | Measured `scrollWidth` = 375 on all 9 pages |
| 3 | Compatibility scores saturated (three people at 97) so ranking meant nothing | Linear scaling clamped at max | Saturating curve `1−e^(−2.4x)`; scores now 9–74 across the seed | API and UI show same numbers |
| 4 | Soundprint rings rendered as dots / vanished | `pathLength` dash animation unsupported; opacity-0 start state hid arcs when animation stalls | Rotation-only entrance animation, never hides content | Visual check |
| 5 | Landing hero: 4-line headline pushed CTAs below the fold; final CTA flush to viewport edge | Oversized type; `margin` shorthand overrode wrapper centring | 3-line headline, smaller scale; `margin-block-start` | Yes |
| 6 | Generic artwork: striped variant looked like a template; all circles shared one variant | Seeds ≡ 1 (mod 4) | Replaced with equalizer art; re-seeded circles so each differs | Yes |
| 7 | Production build silently baked in seed data | `catch` swallowed Next's dynamic-usage signal | Re-throw; `force-dynamic` layout | Build log clean |

## Verified working
Onboarding gating (Continue disabled until 5 artists), persistence → Discover/Soundprint personalisation, booking request end-to-end (UI → Next route → NestJS → Postgres, row verified), API validation (400/409), first-load JS 106–113 kB.

## Known gaps (honest list)
- Follow / Join / Save are client-local; they persist nowhere until accounts (P1).
- Discover for a custom Soundprint is computed client-side (same function as the API); the API only ranks stored handles.
- No audio playback or uploads: tracks are listed, not playable. Opportunities cannot be applied to yet.
- Light theme deferred; keyboard focus and contrast checked by construction, not with an automated axe pass.
- Brief flash of sample content before a saved Soundprint hydrates.
- Pane animations stall in the review browser, so the entrance animation was verified by DOM state, not by watching it play.
- Seed people are fictional; artists are real taste references only.
- Research items marked UNVERIFIED in `01-research.md` (stablecoin/CBN position, naira anchors, NDPA specifics) need legal confirmation.

---

# Milestone 2 re-inspection (accounts, persistence, gigs, safety)

Method: signed in through the real UI (OTP via Mailpit), created a second real user, then inspected Discover, Gigs (all three tabs + applicant panel), Inbox, Settings, Soundprint, Circles, profile, dialogs and the account menu at 1440px and 375px. Automated: 11 Playwright journeys including a Pixel 5 viewport overflow check.

| # | Defect | Found by | Fix |
|---|---|---|---|
| 1 | "Post a gig" wrapped below the tab bar on desktop (tabs forced to 100% width) | Visual | `.tabs.wide` width auto |
| 2 | "My applications"/"My gigs" tab labels wrapped to two lines on mobile | Visual (375px) | Label shortened to "Applied"; tab labels `nowrap` |
| 3 | Demo gigs and drops carried no "Demo" label, blurring seed vs real data | Visual + data-separation review | `demo` flag from API on drops/gigs; tag shown in Gigs and Discover; test asserts every demo item is flagged |
| 4 | Money inputs rejected anything not a multiple of ₦5,000 (`step=5000`) | Playwright (browser validation blocked ₦1,000) | `step=1` everywhere |
| 5 | Re-signing in within 30 s sent no email and no message | Playwright | Cooldown applies only to unused codes; explicit 429 otherwise |
| 6 | Landing used fictional people as if live | Review of "no silent seed" requirement | Live data when present; otherwise generic examples clearly labelled "Example" |

Preserved: the Night Market identity (palette, type, generative art, bento landing, ticket-stub gigs, groove-style Soundprint). New screens reuse existing tokens and components.

Known visual gaps: the sign-in page is intentionally sparse; the empty states for a brand-new production database (no people, no drops) are text-only; no skeleton loaders on server-rendered pages; light theme still deferred. The review browser lags one frame behind interactions, so screenshots were re-taken after actions.

---

# Milestone 3 re-inspection

Signed in through the real UI (email code via Mailpit) with seeded real accounts; inspected Circle feed + composer, Mix Drop, notifications, messages list and thread, settings (preferences, email change, decisions) at 1440 px and 375 px. Automated: axe WCAG 2.2 A/AA scan of 20 pages × 2 sizes, keyboard/dialog-focus checks, overflow checks.

| # | Defect | Fix |
|---|---|---|
| 1 | Muted text below AA contrast on tinted panels and message bubbles (axe `color-contrast`) | Lighter `--mute` token; bubble timestamps use `--dim` |
| 2 | Onboarding progress bar had no accessible name | `aria-label` |
| 3 | Mobile top bar overflowed at 375 px with long handles plus bell/mail icons; 3-tab strip overflowed | Handle label hidden on small screens (accessible name kept); tab strips scroll |
| 4 | Nav unread badge stayed stale after reading until the 30 s poll | Reads emit an event that refreshes counts immediately |
| 5 | Settings heading crowded the button above it (`:first-child` margin rule) | Rule scoped to the profile form |
| 6 | Money inputs rejected values off ₦5,000 steps (found in M2, kept under test) | `step=1` |

Observed and accepted: a member's *first* Mix Drop reflects the data available at signup (labelled in docs); empty states for a production database with no demo data are text-only; the review browser lags one frame behind interactions. No screen-reader testing was performed.
