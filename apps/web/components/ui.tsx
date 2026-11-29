import Link from "next/link";
import { GenArt } from "./GenArt";
import type { Person } from "@mixmatch/contracts";

export const cityName = (slug: string) => ({ lagos: "Lagos", abuja: "Abuja", "port-harcourt": "Port Harcourt", ibadan: "Ibadan" } as Record<string, string>)[slug] ?? slug;

/** The MixMatch logo. `compact` shows the symbol only (tight spaces); otherwise the symbol + outlined wordmark. Both are static SVG files, so they never depend on a webfont. */
export function Wordmark({ href = "/", compact = false, size = 28 }: { href?: string; compact?: boolean; size?: number }) {
  return (
    <Link href={href} className="wordmark" aria-label="MixMatch home">
      <img src="/brand/symbol.svg" alt="" width={size} height={size} className="wm-symbol" />
      {!compact && <img src="/brand/wordmark-bone.svg" alt="" height={size} width={Math.round(size * 3.875)} className="wm-word" />}
    </Link>
  );
}

export function CompatRing({ score, size = 52 }: { score: number; size?: number }) {
  const r = 20, c = 2 * Math.PI * r;
  return (
    <div className="compat" style={{ width: size, height: size }} role="img" aria-label={`${score} percent taste match`}>
      <svg viewBox="0 0 48 48"><circle cx="24" cy="24" r={r} fill="none" stroke="var(--line)" strokeWidth="4" /><circle cx="24" cy="24" r={r} fill="none" stroke="var(--lagoon)" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(score / 100) * c} ${c}`} transform="rotate(-90 24 24)" /></svg>
      <b>{score}</b>
    </div>
  );
}

export const Chip = ({ children }: { children: React.ReactNode }) => <span className="chip">{children}</span>;

export function Avatar({ p, size = 48 }: { p: Pick<Person, "seed" | "name">; size?: number }) {
  return <span className="avatar" style={{ width: size, height: size }}><GenArt seed={p.seed} label={`${p.name} artwork`} /></span>;
}

export const DemoTag = ({ show }: { show?: boolean }) => (show ? <span className="demo-tag" title="Fictional example profile for development">Demo</span> : null);
