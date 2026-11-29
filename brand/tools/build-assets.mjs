// Generates the MixMatch logo SVGs with the wordmark converted to outlines (no font dependency at render time).
// Not a repo dependency: run it from a temp folder where `npm i fontkit` was done, and pass the Bricolage Grotesque variable font:
//   NODE_PATH=<tmp>/node_modules node brand/tools/build-assets.mjs <path-to-BricolageGrotesque[opsz,wdth,wght].ttf>
import { createRequire } from "module";
import { writeFileSync, mkdirSync } from "fs";
const require = createRequire(import.meta.url);
const fk = require("fontkit");
const font = fk.openSync(process.argv[2]).getVariation({ wght: 800, opsz: 48, wdth: 100 });

const INK = "#0D0B0A", BONE = "#F3EBDD", EMBER = "#FF5B2E", LAGOON = "#1FD1B0";
const out = "brand"; mkdirSync(out, { recursive: true });
const svg = (w, h, body, title) => `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-labelledby="t"><title id="t">${title}</title>${body}</svg>\n`;

/** The symbol: two halves that fit together along a sound-wave seam. 64×64 grid, 1.5-unit offset each side of the seam. */
function symbolBody(top, bottom, { clip = true, id = "c" } = {}) {
  const half = (y, sign) => (sign < 0
    ? `M0 0H64V${y}H60C50 ${y + 20} 42 ${y + 20} 32 ${y}C22 ${y - 20} 14 ${y - 20} 4 ${y}H0Z`
    : `M0 64H64V${y}H60C50 ${y + 20} 42 ${y + 20} 32 ${y}C22 ${y - 20} 14 ${y - 20} 4 ${y}H0Z`);
  const defs = clip ? `<defs><clipPath id="${id}"><rect width="64" height="64" rx="16"/></clipPath></defs>` : "";
  return `${defs}<g ${clip ? `clip-path="url(#${id})"` : ""}><path fill="${top}" d="${half(30.5, -1)}"/><path fill="${bottom}" d="${half(33.5, 1)}"/></g>`;
}

// Wordmark outlines. Letter-spacing -0.03em to match the product typography.
function wordmark(fontSize) {
  const run = font.layout("mixmatch"); const k = fontSize / font.unitsPerEm; const track = -0.03 * fontSize;
  let x = 0, d = "";
  for (const [i, g] of run.glyphs.entries()) { d += g.path.scale(k, -k).translate(x, 0).toSVG(); x += run.positions[i].xAdvance * k + track; }
  return { d, width: x - track };
}
const FS = 54; const wm = wordmark(FS);
// vertical centring: centre the x-height band on the symbol centre line (y = 32)
const xh = font.xHeight * (FS / font.unitsPerEm); const baseline = 32 + xh / 2;
const GAP = 16, W = 64 + GAP + Math.ceil(wm.width);
const word = (fill) => `<path transform="translate(${64 + GAP} ${baseline.toFixed(2)})" fill="${fill}" d="${wm.d}"/>`;

const files = {
  "symbol.svg": svg(64, 64, symbolBody(EMBER, LAGOON), "MixMatch symbol"),
  "symbol-mono-ink.svg": svg(64, 64, symbolBody(INK, INK), "MixMatch symbol, ink"),
  "symbol-mono-bone.svg": svg(64, 64, symbolBody(BONE, BONE), "MixMatch symbol, bone"),
  "logo-horizontal-on-dark.svg": svg(W, 64, symbolBody(EMBER, LAGOON) + word(BONE), "MixMatch"),
  "logo-horizontal-on-light.svg": svg(W, 64, symbolBody(EMBER, LAGOON) + word(INK), "MixMatch"),
  "logo-mono-ink.svg": svg(W, 64, symbolBody(INK, INK) + word(INK), "MixMatch"),
  "logo-mono-bone.svg": svg(W, 64, symbolBody(BONE, BONE) + word(BONE), "MixMatch"),
  "wordmark-bone.svg": svg(Math.ceil(wm.width), 64, `<path transform="translate(0 ${baseline.toFixed(2)})" fill="${BONE}" d="${wm.d}"/>`, "MixMatch"),
  "wordmark-ink.svg": svg(Math.ceil(wm.width), 64, `<path transform="translate(0 ${baseline.toFixed(2)})" fill="${INK}" d="${wm.d}"/>`, "MixMatch"),
  // App icon: ink tile, symbol at 64% (inside the maskable safe zone of 80%).
  "app-icon.svg": svg(512, 512, `<rect width="512" height="512" fill="${INK}"/><g transform="translate(92 92) scale(5)">${symbolBody(EMBER, LAGOON, { id: "a" })}</g>`, "MixMatch app icon"),
};
for (const [n, s] of Object.entries(files)) writeFileSync(`${out}/${n}`, s);
console.log("wrote", Object.keys(files).length, "files; horizontal logo", W + "x64");
