# 13 · Brand guidelines

## Concept
The MixMatch mark is a **wave-seam square**: two halves (ember above, lagoon below) split by a single sound-wave line. Two people, two tastes, one match; the seam is the signal between them. It is original, reads at 16px, and avoids the generic Venn/ring and the arch-"M" shapes we rejected (too close to existing marks).

Audit of the previous logo: two thin overlapping rings failed below 24px, read as a generic Venn/payments mark, had no square or favicon form, and was inline text/SVG in the component rather than a shipped asset.

## Assets (`brand/`, copied to `apps/web/public/brand/`)
| File | Use |
|---|---|
| `logo-horizontal-on-dark.svg`, `logo-horizontal-on-light.svg` | Primary lockup |
| `wordmark-bone.svg` (+ light/ink variants) | Wordmark only (outlined text, no font dependency) |
| `symbol.svg`, `symbol-mono-ink.svg`, `symbol-mono-bone.svg` | Compact symbol, avatars, tight spaces |
| `logo-mono-bone.svg`, `logo-mono-ink.svg` | One-colour print, stamps, coloured backgrounds |
| `app-icon.svg` | Square app tile (ink background, symbol at 64%) |
| `png/` | favicon 16/32/48, `favicon.ico`, apple-touch-icon, icon-192/512, maskable-512, `og-image.png` (1200×630) |

Rebuild: `node brand/tools/build-assets.mjs && node brand/tools/render-png.mjs` (fontkit outlines the wordmark; Playwright rasterises). SVGs contain only paths and fills: no scripts, no external references, no fonts.

App integration: `Wordmark` in `components/ui.tsx` (rail, topbar, auth, landing, footer), `app/icon.svg`, `favicon.ico`, `apple-icon.png`, `opengraph-image.png`, `manifest.ts`, and metadata in `app/layout.tsx`.

## Rules
- **Clear space:** at least the height of the symbol's wave seam gap ×2, i.e. ¼ of the symbol's height on every side.
- **Minimum size:** horizontal logo 96px wide; symbol 16px; below ~360px viewport the topbar may use the symbol alone (`compact`).
- **Backgrounds:** full colour on ink `#0D0B0A`/`#161210` or bone; otherwise a monochrome variant. Never recolour, outline, rotate, stretch, add shadows or place on busy imagery.
- **Contrast:** bone on ink is 15:1; ink on bone likewise; ember/lagoon halves are non-text and exceed 3:1 against ink.

## Colour, type, tokens
Night Market, dark theme only (no theme switch). Tokens live at the top of `apps/web/app/globals.css`: surfaces, text, brand/semantic roles (`--primary`, `--positive`, `--warning`, `--danger`, `--focus`), type scale, 4px spacing scale, radii, elevation, motion and layout. Display: Bricolage Grotesque; body: Hanken Grotesk. See `docs/04-design-system.md`.

## Influences (principles, not copies)
Spotify: art-first cards, one dominant action colour on near-black, generous touch targets, shelf-style browsing. SoundCloud: creator profile as the unit, waveform/anthem decoration. MixMatch's own identity comes from the warm black palette, the ember/lagoon pairing, seeded generative art and the Soundprint visual.
