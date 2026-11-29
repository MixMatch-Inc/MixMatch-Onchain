# 14 · UI audit

## Baseline (before this milestone)
Typecheck, lint, 173 API tests, 18 browser journeys, production builds: passing. `pnpm audit --prod`: 2 high advisories (`multer`, `body-parser`) → fixed with pnpm overrides. Journey F failed only because its hard-coded 2026-10 dates had passed → made date-independent.

## Inventory
Public: `/`, `/auth`, `/legal/terms`, `/legal/privacy`, `/onboarding`, `/u/[handle]`, not-found/error. Member: `/discover` (people/music tabs, filters, follow/save), `/soundprint`, `/circles`, `/circles/[slug]` (feed, composer, join/leave, report), `/posts/[id]`, `/drop`, `/opportunities` (gigs, apply), `/inbox`, `/messages`, `/messages/[id]`, `/notifications`, `/settings` (profile, privacy, email change, sessions, blocked, export, deletion, appeals). Staff: `/admin/reports` (MFA gated). Shell: rail, topbar, bottom nav, account menu, message/notification badges, toasts, dialogs.

## Changes made
- **Design system:** `globals.css` reorganised into tokens → base → primitives → components → shell → pages. One button system (48/44px, hover/pressed/selected/disabled/`aria-busy` spinner), field states (`aria-invalid`, focus ring), cards, notice, tabs, menu, dialog, toast, skeleton, empty-state classes, `prefers-reduced-motion` and `prefers-contrast`/forced-colors handling, consistent `:focus-visible` ring, `overflow-wrap` on headings/paragraphs for 320px.
- **Shell:** new logo; active-route indicator (rail bar / bottom-nav bar); account menu supports ArrowUp/Down/Home/End/Escape and returns focus.
- **Brand:** logo system, favicon/app icons/manifest/OG image.
- **Tooling:** eslint ignores `brand/tools`; build env documented (`API_URL`, `INTERNAL_PROXY_KEY`).

## Not done / limitations
Honest scope notes: the per-page layout redesigns planned (artwork-first Discover shelves, creator-profile hero with follower stats, circles card grid), a shared `EmptyState` component and route-level loading skeletons are **not implemented**; the CSS classes for them exist. Existing pages keep their prior layouts with the new tokens applied. Automated axe scans cover all routes at five widths; manual screen-reader testing was not performed.
