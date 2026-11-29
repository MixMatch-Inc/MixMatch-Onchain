import { arcPath, pick3, rng } from "@/lib/art";

/** The Soundprint: concentric rings, one per artist, arc length = affinity. Reads like a record groove. */
export function SoundprintViz({ seed, artists, size = 520 }: { seed: number; artists: string[]; size?: number }) {
  const r = rng(seed);
  const [c1, c2, c3] = pick3(seed);
  const cols = [c1, c2, c3, "#F3EBDD"];
  const rings = artists.slice(0, 8);
  return (
    <svg className="sp-viz" viewBox="0 0 200 200" width={size} height={size} role="img" aria-label={`Soundprint built from ${rings.join(", ")}`}>
      <circle cx="100" cy="100" r="96" fill="#0D0B0A" stroke="#2A241F" />
      {rings.map((name, i) => {
        const rad = 88 - i * 9.4;
        const start = r() * 360;
        const segs = 2 + Math.floor(r() * 3);
        return (
          <g key={name} style={{ ["--d" as string]: `${i * 90}ms` }} className="sp-ring">
            <circle cx="100" cy="100" r={rad} fill="none" stroke="#2A241F" strokeWidth="0.6" />
            {Array.from({ length: segs }).map((_, k) => {
              const a0 = start + k * (360 / segs) + r() * 20;
              const len = 28 + r() * (360 / segs - 50);
              return <path key={k} d={arcPath(100, 100, rad, a0, a0 + len)} fill="none" stroke={cols[(i + k) % 4]} strokeWidth={4.2 - i * 0.18} strokeLinecap="round" />;
            })}
          </g>
        );
      })}
      <circle cx="100" cy="100" r="9" fill={c1} /><circle cx="100" cy="100" r="2.2" fill="#0D0B0A" />
    </svg>
  );
}
