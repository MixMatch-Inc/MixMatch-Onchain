import { BadRequestException } from "@nestjs/common";

export const ROLES = ["fan", "dj", "producer", "vocalist", "songwriter", "promoter", "engineer"] as const;
export const MOODS = ["late-night", "pre-game", "heartbreak", "worship", "gym", "road-trip", "focus", "owambe"] as const;
export const INTENTS = ["discover", "collab", "gigs", "scene"] as const;
export const RESERVED_HANDLES = new Set(["admin", "administrator", "support", "mixmatch", "moderator", "staff", "help", "api", "me", "you", "root", "system", "security", "official"]);
export const HANDLE_RE = /^[a-z0-9._]{3,30}$/;

/** Today in Lagos (WAT, UTC+1) as YYYY-MM-DD. */
export const todayWAT = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
export function assertFutureDate(d: string, maxDays = 730) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d))) throw new BadRequestException("date_invalid");
  const t = todayWAT();
  if (d < t) throw new BadRequestException("date_in_past");
  if (Date.parse(d) - Date.parse(t) > maxDays * 86400_000) throw new BadRequestException("date_too_far");
}
export const isPgUnique = (e: any) => e?.code === "23505";
