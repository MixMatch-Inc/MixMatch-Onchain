# 01 — Research & Decisions

Research performed 2026-10-22. Sources are secondary where noted; items marked **UNVERIFIED** must be checked against primary documents before launch. Every finding lists the decision it drives.

## 1. Competitive inspection

| Product | Observed (live fetch / search) | Weakness we exploit | Decision |
|---|---|---|---|
| **Audiomack** ([audiomack.com](https://audiomack.com)) | Left-nav (Discover, Charts, Browse, Feed, Library), genre chip row, stacked 5-item modules (Trending Songs/Albums/Recently Added). #1 music app in Nigeria on iOS+Android per InterSpace citing Music Ally (15.3M MAU, 4.9M DAU) — secondary source. | Homepage has almost no social/community signal, no play counts or context on cards; discovery = charts + recency. Identity of the *listener* is absent. | D1: Lead with **who** (people, scenes) not just **what** (charts). Never compete on catalog; interoperate. |
| **Bandcamp** ([bandcamp.com](https://bandcamp.com)) | Live sales ticker, "fans have paid artists $X", editorial, fan-curated playlists, city and genre tags. | Distinctive but commerce-led; no live community/booking layer. | D2: Borrow the *proof of support* idea (visible, honest numbers) and place/city tags as a first-class dimension. |
| **Boomplay** | Fetch blocked. Reports 46M ad-supported users, ~86% of 75M global users in sub-Saharan Africa (Billboard, secondary). | — | D3: Treat as local incumbent for catalog; do not host/stream catalog in MVP. |
| **Spotify** | Dev-platform tightened: Nov 2024 removed audio-features/recommendations/related-artists for new apps; May 2025 extended quota needs registered org + 250k MAU; Feb 2026 dev mode needs Premium owner, 5 users, endpoints removed; Developer Terms v10 bans using Spotify content to train ML (secondary sources: headphonesty, community.spotify.com). | Cannot build a taste engine on Spotify data. | D4: **Soundprint is built from first-party signals** (artist picks, tracks, scenes, roles, mood) — streaming import is optional, post-MVP, and never required. |
| **SoundCloud / Last.fm / Apple** | SoundCloud public API generally not for commercial use, no storing content; Last.fm commercial use needs contact; Apple MusicKit data storage unclear. | Legal risk of scraping/storing. | D5: Store only user-entered or link-out metadata; preview/embeds via official embed players only. |
| **Gen Z discovery** | Friends/peer recommendations and collaborative playlists drive engagement; TikTok discovery → poor conversion to fandom (vendor-sourced, low confidence). | Discovery without relationship. | D6: Every Discover item is routed through a person or scene ("because Tobi in Yaba circle..."). |

## 2. Nigerian market

- Smartphone penetration 75% (2025), 88% Android (KPMG/Orange). Entry device ≈ $54. → **D7: Android-first performance budget**: no heavy client JS, WebP/AVIF/CSS-generated art, no autoplay video, works on 360px.
- Data cost rose (NCC +50% tariff Jan 2025; 1GB ≈ ₦431–638). → **D8: Data-light**: SSR, <150KB initial JS target, no remote font dependency beyond a self-hosted subset, audio previews are tap-to-load.
- Lagos is the centre; Abuja, Port Harcourt, Ibadan, Ilorin growing; Alté is a scene/mindset not a genre; Afrobeats dominates; artists outside Lagos find it harder to break (Guardian/Complex/Leadership). → **D9: Scenes (Circles) are city × sound**, launching Lagos, Abuja, Port Harcourt, Ibadan; the home screen pins your city.
- Bookings happen via WhatsApp/Instagram DMs; trust and deposits are the gap (marketplace-guide, not Nigeria-specific data — directional). → **D10: Opportunities = structured briefs with fee range, date, city, and WhatsApp-friendly share links**; escrow/deposits in a later phase.
- Payments: bank transfer is the top channel (Paystack 58% in 2023; Flutterwave ~51.8%; CBN ~52% by volume), cards fail more at high values; USSD supported. → **D11: Fiat-first checkout via Paystack/Flutterwave transfer + card; Stellar is an isolated settlement/payout adapter**, never in the identity or UI vocabulary.
- Spotify Premium ≈ ₦1,600/mo (secondary) → low willingness to pay for listening; monetise creators/bookings, not listeners.

## 3. Regulation & policy

- **NDPA 2023 / GAID 2025**: lawful basis & consent, parental consent for children, cross-border transfer needs adequacy/safeguards/consent (secondary summaries). → **D12: 18+ at launch** (avoids children's regime and booking/payment minors issues), explicit consent copy, region-tagged data, data export/delete endpoints on roadmap, DPIA before launch. **Verify with Nigerian counsel.**
- **ISA 2025** brings digital assets under SEC; CBN position on stablecoins unclear in my results. → **D13: Stellar usage limited to payment rails via a licensed anchor/partner; no token issuance, no collectibles in MVP.** **UNVERIFIED** — legal review required.
- Stellar: Soroban live Feb 2024, USDC native, SEP-24/SEP-31 anchors; naira anchor existence **UNVERIFIED**. → Payments module is an interface (`PaymentProvider`) with a fake + Paystack adapter first, Stellar adapter later.

## 4. Design system & accessibility
- WCAG 2.2 AA: target size ≥24px (we use ≥44px), focus not obscured by sticky bars, dragging alternatives, accessible auth (no CAPTCHA puzzles; email magic link/OTP), consistent help. → built into the design system (see `02-design-system.md`).
- Product feel: nightlife/scene, not generic SaaS. Dark-first, warm "lagoon" palette, high-contrast type, art generated deterministically per identity (no stock placeholders).

## 5. Authentication research (milestone 2)
Sources are secondary where noted; confirm against the originals before relying on exact figures.
- **Magic link vs code.** Okta documents that magic links are tied to the originating browser/device and are disabled when opened elsewhere, with an OTP as the fallback ([Okta](https://developer.okta.com/docs/guides/email-magic-links-overview/main/)). Vendor comparisons note in-app-browser breakage and enterprise scanners consuming single-use links ([Scalekit](https://www.scalekit.com/blog/otp-vs-magic-links-passwordless-authentication), [MojoAuth](https://mojoauth.com/blog/12-passwordless-authentication-methods-compared-which-one-is-right-for-your-users.md)). → **D14: email code as the primary path** (works on a phone that opens mail in a webview; supports paste/autofill for WCAG 3.3.8).
- **OTP hygiene.** Short TTL, single use, strict attempt limits, invalidate on success; a 6-digit code has ~1M possibilities so limits matter (summary of OWASP guidance in [Makerkit's OTP docs](https://makerkit.dev/docs/md/nextjs-prisma/better-auth/otp-plugin) and [ColdLetter](https://coldletter.com/blog/email-otp/), secondary). → 10 min TTL, 5 tries per code, per-email/per-IP/day caps, HMAC at rest.
- **Assurance level.** NIST SP 800-63B says email shall not be used as an out-of-band authenticator ([NIST 800-63B v1.1 PDF](https://wiki.owasp.org/images/6/6f/2017-06-20_NIST_800-63B_v1.1.pdf); Rev 4 summaries: [NIST change log](https://pages.nist.gov/800-63-4/sp800-63b/changelog)). → **D15: email-code sign-in is acceptable for discovery/community, not for authorising payments; step-up auth is a prerequisite for the payments phase.**
- **Cookies/sessions.** HttpOnly, Secure, SameSite=Lax/Strict as baseline, absolute + idle timeouts, logout invalidation ([OWASP ASVS V3.4 annotated](https://owasp-aasvs4.readthedocs.io/en/latest/V3.4.html), [OWASP WSTG cookie attributes](https://wstg.owasp.org/latest/4-Web_Application_Security_Testing/06-Session_Management_Testing/02-Testing_for_Cookies_Attributes)). The `__Host-` prefix rules and exact timeout values were **not confirmed** by these searches; values chosen (7 d idle / 30 d absolute) are a documented product decision.
