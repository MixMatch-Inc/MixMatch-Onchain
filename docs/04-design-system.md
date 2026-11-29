# 04 — Design System: "Night Market"

**Concept:** a Lagos night out, not a SaaS dashboard. Warm-black surfaces, bone-white type, one hot accent (Ember) and a cool counter-accent (Lagoon). Identity comes from *generative art seeded per person/circle* — no stock imagery, no placeholder gradients reused across entities.

## Tokens
| Token | Value | Use |
|---|---|---|
| ink-0/1/2/3 | #0D0B0A / #161210 / #1F1A16 / #2A241F | page / surface / raised / line |
| bone | #F3EBDD | primary text (contrast on ink-0 ≈ 16:1) |
| bone-dim | #B8AE9E | secondary text (≥ 7:1) |
| ember | #FF5B2E | primary action, live/hot |
| lagoon | #1FD1B0 | secondary, positive, compatibility |
| gold | #F2B84B | opportunities/money |
| orchid | #A78BFA | moods |
Light theme: deferred. The generative art and palette are designed for dark surfaces; a light theme needs its own art pass.

## Type
Display: **Bricolage Grotesque** (700–800, tight tracking, large optical sizes). Body/UI: **Hanken Grotesk**. Numerals tabular for fees/scores. Scale: 12/14/16/18/24/36/56/96 (clamp on display). Body ≥16px, line-height 1.5.

## Layout & spacing
4px base; 8/12/16/24/32/48/80. Content max 1200; reading 640. Mobile: bottom nav, 16px gutters. Desktop (≥960): left rail + content + optional context column.
**Anti-patterns banned:** three-identical-cards rows, centered hero + gradient blob, icon-in-circle feature grids, lorem placeholders. Vary rhythm: lists, full-bleed bands, asymmetric splits, dense tables where data is dense.

## Components
GenArt (seeded SVG cover/avatar) · CompatRing · ReasonChip · Chip/Toggle · Tabs · PersonRow · DropRow · CircleHeader · OppCard (ticket-stub form) · Stepper · BottomNav/Rail · Button (primary/ghost/quiet) · EmptyState.
Rules: touch targets ≥44px; visible 2px focus ring (offset, never clipped by sticky bars via `scroll-margin`); `prefers-reduced-motion` disables motion; no hover-only affordances; color never sole signal; every control either works or isn't rendered.

## Motion
Short (150–250ms) ease-out; one signature moment: the Soundprint reveal (rings draw in). Reduced-motion = instant.
