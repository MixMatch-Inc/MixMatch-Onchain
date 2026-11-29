import { pick3, rng, arcPath } from "@/lib/art";

/** Square generative cover. Variant derives from seed, so entities are visually distinct. */
export function GenArt({ seed, className = "", label }: { seed: number; className?: string; label?: string }) {
  const r = rng(seed);
  const [c1, c2, c3] = pick3(seed);
  const v = seed % 4;
  const id = `g${seed}`;
  const shapes: React.ReactNode[] = [];
  if (v === 0) {
    shapes.push(<circle key="s" cx={30 + r() * 40} cy={30 + r() * 40} r={20 + r() * 10} fill={c1} />);
    for (let i = 0; i < 5; i++) shapes.push(<circle key={i} cx="50" cy="50" r={14 + i * 10} fill="none" stroke={i % 2 ? c2 : c3} strokeWidth={1.4 + r() * 2.4} opacity=".85" />);
  } else if (v === 1) {
    shapes.push(<circle key="s" cx={50} cy={56} r={26 + r() * 8} fill={c1} opacity=".9" />);
    for (let i = 0; i < 13; i++) { const h = 14 + r() * 62 * Math.sin(((i + 1) / 14) * Math.PI); shapes.push(<rect key={i} x={9 + i * 6.7} y={50 - h / 2} width="4" height={h} rx="2" fill={i % 2 ? c2 : "#F3EBDD"} />); }
  } else if (v === 2) {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) shapes.push(<circle key={`${x}-${y}`} cx={7 + x * 12.5} cy={7 + y * 12.5} r={1 + r() * 4.8} fill={(x + y) % 3 === 0 ? c1 : (x + y) % 3 === 1 ? c2 : c3} />);
  } else {
    for (let i = 0; i < 6; i++) { const a = r() * 300; shapes.push(<path key={i} d={arcPath(50, 50, 10 + i * 7.5, a, a + 80 + r() * 160)} fill="none" stroke={[c1, c2, c3][i % 3]} strokeWidth={3 + r() * 4} strokeLinecap="round" />); }
    shapes.push(<circle key="d" cx="50" cy="50" r="5" fill={c1} />);
  }
  return (
    <svg className={`art ${className}`} viewBox="0 0 100 100" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} preserveAspectRatio="xMidYMid slice">
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={c1} stopOpacity=".22" /><stop offset="1" stopColor="#0D0B0A" /></linearGradient></defs>
      <rect width="100" height="100" fill="#161210" /><rect width="100" height="100" fill={`url(#${id})`} />
      {shapes}
    </svg>
  );
}
