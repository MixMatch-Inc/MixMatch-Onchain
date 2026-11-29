// Rasterises the SVG assets to the PNG/ICO files the app needs, using the Playwright Chromium already installed for the browser tests.
//   node brand/tools/render-png.mjs <path-to-BricolageGrotesque.ttf>
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { pathToFileURL } from "url";
import path from "path";

const fontUrl = pathToFileURL(path.resolve(process.argv[2])).href;
const read = (f) => readFileSync(`brand/${f}`, "utf8");
const dataUri = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
mkdirSync("apps/web/public/brand", { recursive: true }); mkdirSync("brand/png", { recursive: true });
const browser = await chromium.launch(); const ctx = await browser.newContext({ deviceScaleFactor: 1 });
async function shot(html, w, h, file, transparent = false) {
  const page = await ctx.newPage(); await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<style>@font-face{font-family:B;src:url("${fontUrl}");font-weight:200 800}html,body{margin:0;background:${transparent ? "transparent" : "#0D0B0A"}}</style>${html}`);
  await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: file, omitBackground: transparent }); await page.close();
}
const img = (svg, w, h) => `<img src="${dataUri(svg)}" width="${w}" height="${h}" style="display:block">`;
// favicon + app icons
for (const s of [16, 32, 48]) await shot(img(read("symbol.svg"), s, s), s, s, `brand/png/favicon-${s}.png`, true);
await shot(img(read("app-icon.svg"), 180, 180), 180, 180, "brand/png/apple-touch-icon.png");
await shot(img(read("app-icon.svg"), 192, 192), 192, 192, "brand/png/icon-192.png");
await shot(img(read("app-icon.svg"), 512, 512), 512, 512, "brand/png/icon-512.png");
// maskable: full-bleed ink with the symbol inside the 80% safe zone (already 64%)
await shot(img(read("app-icon.svg"), 512, 512), 512, 512, "brand/png/icon-maskable-512.png");
// social card 1200x630
await shot(`<div style="width:1200px;height:630px;display:flex;flex-direction:column;justify-content:center;padding:0 96px;box-sizing:border-box;background:radial-gradient(circle at 85% 20%, #2a1a12 0, #0D0B0A 55%);color:#F3EBDD;font-family:B,sans-serif">
  ${img(read("logo-horizontal-on-dark.svg"), 492, 96)}
  <div style="font-weight:800;font-size:76px;line-height:1;letter-spacing:-.035em;margin-top:56px;max-width:980px">Find your people.<br><span style="color:#1FD1B0">Find your sound.</span><br><span style="color:#F2B84B">Find your next opportunity.</span></div>
  <div style="margin-top:36px;font-size:26px;color:#B8AE9E;font-weight:500;letter-spacing:.01em">Music discovery, community and gigs for Nigeria's scene</div></div>`, 1200, 630, "brand/png/og-image.png");
await browser.close();

// ICO container embedding the PNGs (valid since Windows Vista; supported by every current browser)
const sizes = [16, 32, 48]; const pngs = sizes.map((s) => readFileSync(`brand/png/favicon-${s}.png`));
const head = Buffer.alloc(6); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let offset = 6 + 16 * sizes.length; const dirs = [];
sizes.forEach((s, i) => { const e = Buffer.alloc(16); e.writeUInt8(s, 0); e.writeUInt8(s, 1); e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(pngs[i].length, 8); e.writeUInt32LE(offset, 12); offset += pngs[i].length; dirs.push(e); });
writeFileSync("brand/png/favicon.ico", Buffer.concat([head, ...dirs, ...pngs]));
console.log("rendered");
