// Deterministic generative art. Same seed → same artwork, so every person/circle looks like itself.
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const HUES = ["#FF5B2E", "#1FD1B0", "#F2B84B", "#A78BFA", "#FF7AA8", "#5BC0FF"];
export function pick3(seed: number): [string, string, string] {
  const r = rng(seed * 31 + 7);
  const a = Math.floor(r() * HUES.length);
  const b = (a + 1 + Math.floor(r() * (HUES.length - 1))) % HUES.length;
  let c = (b + 1 + Math.floor(r() * (HUES.length - 1))) % HUES.length;
  if (c === a) c = (c + 1) % HUES.length;
  return [HUES[a], HUES[b], HUES[c]];
}
const pt = (cx: number, cy: number, r: number, deg: number) => {
  const t = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(t), cy + r * Math.sin(t)] as const;
};
export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number) {
  const [x0, y0] = pt(cx, cy, r, a0), [x1, y1] = pt(cx, cy, r, a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
