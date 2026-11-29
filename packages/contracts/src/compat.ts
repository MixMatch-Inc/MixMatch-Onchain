import type { Artist, Compat, Person } from "./types";

/** Explainable taste compatibility. Inverse-popularity weighting: sharing a niche artist counts more. */
export function compat(a: Person, b: Person, artists: Artist[]): Compat {
  const pop = new Map(artists.map((x) => [x.name, x.popularity]));
  const shared = a.artists.filter((x) => b.artists.includes(x));
  const w = (n: string) => 1.6 - (pop.get(n) ?? 0.5);
  const union = new Set([...a.artists, ...b.artists]);
  const num = shared.reduce((s, n) => s + w(n), 0);
  const den = [...union].reduce((s, n) => s + w(n), 0) || 1;
  const artistScore = num / den;
  const sharedScenes = a.scenes.filter((s) => b.scenes.includes(s));
  const sharedMoods = a.moods.filter((m) => b.moods.includes(m));
  const sceneScore = sharedScenes.length / Math.max(1, new Set([...a.scenes, ...b.scenes]).size);
  const moodScore = sharedMoods.length / Math.max(1, new Set([...a.moods, ...b.moods]).size);
  const cityBonus = a.city === b.city ? 1 : 0;
  const raw = 0.55 * artistScore + 0.2 * sceneScore + 0.15 * moodScore + 0.1 * cityBonus;
  const score = Math.max(9, Math.min(96, Math.round(100 * (1 - Math.exp(-2.4 * raw)))));
  const reasons: string[] = [];
  const niche = [...shared].sort((x, y) => (pop.get(x) ?? 0.5) - (pop.get(y) ?? 0.5));
  if (niche.length) reasons.push(niche.length > 2 ? `${niche.slice(0, 2).join(" + ")} + ${niche.length - 2} more` : `Both play ${niche.join(" + ")}`);
  if (sharedScenes.length) reasons.push(`Same scene: ${sharedScenes[0]}`);
  if (cityBonus) reasons.push(`Both in ${cap(a.city)}`);
  if (sharedMoods.length) reasons.push(`${sharedMoods[0].replace("-", " ")} energy`);
  return { score, reasons: reasons.slice(0, 3), sharedArtists: shared };
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const naira = (n: number) => "₦" + n.toLocaleString("en-NG");
