import { parseMusicLink } from "@mixmatch/contracts";

/** External listening link. Re-validated on render so a bad value stored by any path can never become a clickable unsafe URL. */
export function MusicLink({ url, providerName, label }: { url?: string; providerName?: string; label?: string }) {
  if (!url) return null;
  const v = parseMusicLink(url);
  if (!v.ok) return <span style={{ color: "var(--mute)", fontSize: 14 }}>Link unavailable</span>;
  return <a className="listen" href={v.url} target="_blank" rel="noopener noreferrer nofollow">{label ?? `Listen on ${providerName ?? v.providerName}`} <span aria-hidden>↗</span><span className="sr-only"> (opens in a new tab)</span></a>;
}
