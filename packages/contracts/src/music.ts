/** Music references: a name, an attribution and an optional external listening link. MixMatch never fetches, proxies or stores audio or remote metadata. */
export type MusicKind = "track" | "artist" | "album" | "playlist";
export interface MusicRef { kind: MusicKind; title: string; artist?: string; url?: string; provider?: string }

export const MUSIC_PROVIDERS: { id: string; name: string; hosts: string[] }[] = [
  { id: "spotify", name: "Spotify", hosts: ["open.spotify.com", "spotify.link"] },
  { id: "apple-music", name: "Apple Music", hosts: ["music.apple.com"] },
  { id: "youtube", name: "YouTube", hosts: ["youtube.com", "music.youtube.com", "youtu.be"] },
  { id: "soundcloud", name: "SoundCloud", hosts: ["soundcloud.com", "on.soundcloud.com"] },
  { id: "audiomack", name: "Audiomack", hosts: ["audiomack.com"] },
  { id: "boomplay", name: "Boomplay", hosts: ["boomplay.com"] },
  { id: "bandcamp", name: "Bandcamp", hosts: ["bandcamp.com"] },
  { id: "tidal", name: "TIDAL", hosts: ["tidal.com", "listen.tidal.com"] },
  { id: "deezer", name: "Deezer", hosts: ["deezer.com", "deezer.page.link"] },
];
export const providerName = (id?: string | null) => MUSIC_PROVIDERS.find((p) => p.id === id)?.name ?? null;

export type LinkResult = { ok: true; url: string; provider: string; providerName: string } | { ok: false; reason: "too_long" | "invalid_url" | "https_required" | "credentials_not_allowed" | "unsupported_provider" | "bad_port" };

/** Strict allow-list validation. https only, no credentials, no odd ports, host must be (a subdomain of) a known provider. Fragment is dropped. */
export function parseMusicLink(raw: string): LinkResult {
  const s = (raw ?? "").trim();
  if (s.length > 500) return { ok: false, reason: "too_long" };
  let u: URL;
  try { u = new URL(s); } catch { return { ok: false, reason: "invalid_url" }; }
  if (u.protocol !== "https:") return { ok: false, reason: "https_required" };
  if (u.username || u.password) return { ok: false, reason: "credentials_not_allowed" };
  if (u.port && u.port !== "443") return { ok: false, reason: "bad_port" };
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  const p = MUSIC_PROVIDERS.find((x) => x.hosts.some((h) => host === h || host.endsWith("." + h)));
  if (!p) return { ok: false, reason: "unsupported_provider" };
  u.hash = ""; u.port = "";
  return { ok: true, url: u.toString(), provider: p.id, providerName: p.name };
}
