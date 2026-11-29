import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import type { Artist, Circle, City, Drop, Opportunity, Person } from "@mixmatch/contracts";
import { API_URL, INTERNAL_KEY } from "./server-env";

export class ApiError extends Error { constructor(public status: number, message = String(status)) { super(message); } }
export class NotFound extends ApiError { constructor() { super(404, "not_found"); } }

/** Server-side GET against the API, forwarding the visitor's session cookie. There is deliberately no fallback data: failures surface as errors. */
export async function get<T>(path: string): Promise<T> {
  const jar = await cookies();
  const cookie = jar.getAll().map((c) => `${c.name}=${c.value}`).join("; ");
  let r: Response;
  try { r = await fetch(`${API_URL}${path}`, { cache: "no-store", headers: { ...(cookie ? { cookie } : {}), ...(INTERNAL_KEY ? { "x-internal-key": INTERNAL_KEY } : {}) }, signal: AbortSignal.timeout(8000) }); }
  catch { throw new ApiError(503, "api_unreachable"); }
  if (r.status === 404) throw new NotFound();
  if (!r.ok) throw new ApiError(r.status);
  return (await r.json()) as T;
}

export interface SessionInfo { authenticated: boolean; account?: { email: string; isStaff: boolean }; handle?: string | null; recentAuth?: boolean }
export const getSession = cache(() => get<SessionInfo>("/v1/auth/session"));
export const getMe = cache(async () => { const s = await getSession(); return s.authenticated ? get<{ account: { email: string; isStaff: boolean }; profile: Person | null }>("/v1/me") : null; });

export const getCities = () => get<City[]>("/v1/cities");
export const getArtists = () => get<Artist[]>("/v1/artists");
export const getPeople = () => get<Person[]>("/v1/people");
export const getPerson = (h: string) => get<Person>(`/v1/people/${encodeURIComponent(h)}`);
export const getCircles = () => get<Circle[]>("/v1/circles");
export const getCircle = (s: string) => get<{ circle: Circle; drops: Drop[]; nextCursor: string | null; members: Person[]; lead: Person | null; locked: boolean; canPost: boolean }>(`/v1/circles/${encodeURIComponent(s)}`);
export const getDrops = () => get<Drop[]>("/v1/drops");
export const getOpportunities = () => get<Opportunity[]>("/v1/opportunities");
export const getDiscover = () => get<{ person: Person; compat: { score: number; reasons: string[]; sharedArtists: string[] } }[]>("/v1/discover");
export const getPost = (id: string) => get<Drop>(`/v1/posts/${encodeURIComponent(id)}`);
