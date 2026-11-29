export type Role = "fan" | "dj" | "producer" | "vocalist" | "songwriter" | "promoter" | "engineer";
export type Mood = "late-night" | "pre-game" | "heartbreak" | "worship" | "gym" | "road-trip" | "focus" | "owambe";
export type Intent = "discover" | "collab" | "gigs" | "scene";

export interface City { slug: string; name: string; blurb: string }
export interface Artist { id: string; name: string; scenes: string[]; popularity: number } // popularity 0..1
export interface Person {
  handle: string; name: string; city: string; roles: Role[]; bio: string;
  artists: string[]; moods: Mood[]; scenes: string[]; anthem: { title: string; artist: string };
  obsession: string; seed: number; available?: boolean; rate?: { from: number; to: number; unit: string };
  tracks?: { title: string; kind: string; year: number }[];
  circles: string[]; since: string;
  intent?: Intent[]; demo?: boolean; discoverable?: boolean; suspended?: boolean; allowMessages?: boolean; anthemUrl?: string; anthemProvider?: string;
}
export interface Drop { id: string; circle: string; by: string; title: string; artist: string; note: string; saves: number; ago: string; saved?: boolean; demo?: boolean;
  kind?: "track" | "artist" | "album" | "playlist" | "note"; url?: string; provider?: string; providerName?: string; mine?: boolean; edited?: boolean; createdAt?: string; circleName?: string }
export interface Circle {
  slug: string; name: string; city: string; sound: string; blurb: string; members: number;
  rules: string[]; next?: { title: string; when: string; where: string }; seed: number; lead?: string; joined?: boolean; visibility?: "public" | "members"; locked?: boolean;
}
export interface Opportunity {
  id: string; kind: "DJ set" | "Feature" | "Session" | "Performance"; title: string; city: string;
  date: string; feeMin: number; feeMax: number; by: string; wants: Role[]; applicants: number; blurb: string;
  status?: "open" | "closed" | "filled"; mine?: boolean; demo?: boolean; myApplication?: { id: string; status: ApplicationStatus };
}
export type ApplicationStatus = "applied" | "shortlisted" | "accepted" | "declined" | "withdrawn";
export type BookingStatus = "pending" | "accepted" | "declined" | "cancelled";
/** Allowed gig-application transitions. Poster drives shortlisted/accepted/declined; applicant may withdraw. */
export const POSTER_TRANSITIONS: Record<string, ApplicationStatus[]> = { applied: ["shortlisted", "declined"], shortlisted: ["accepted", "declined"], accepted: [], declined: [], withdrawn: [] };
export const WITHDRAWABLE: ApplicationStatus[] = ["applied", "shortlisted"];
export interface Compat { score: number; reasons: string[]; sharedArtists: string[] }
