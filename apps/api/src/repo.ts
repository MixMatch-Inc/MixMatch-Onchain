import { Inject, Injectable } from "@nestjs/common";
import { Pool } from "pg";
import { providerName, type Artist, type Circle, type City, type Drop, type Opportunity, type Person } from "@mixmatch/contracts";
import { CONFIG, Config } from "./config";
import { PG } from "./db/db.module";

const PERSON_SQL = `
  SELECT u.handle, u.name, u.city, u.roles, u.bio, u.available, u.rate_from, u.rate_to, u.rate_unit, u.seed, u.joined, u.tracks, u.kind, u.discoverable, u.status, u.allow_messages,
         COALESCE(p.artists,'{}') artists, COALESCE(p.moods,'{}') moods, COALESCE(p.scenes,'{}') scenes, COALESCE(p.intent,'{}') intent,
         COALESCE(p.anthem_title,'') anthem_title, COALESCE(p.anthem_artist,'') anthem_artist, COALESCE(p.obsession,'') obsession, p.anthem_url, p.anthem_provider,
         COALESCE((SELECT array_agg(m.circle ORDER BY m.circle) FROM circles.members m WHERE m.handle = u.handle), '{}') AS circles
  FROM identity.users u LEFT JOIN soundprint.prints p USING (handle)`;
export const toPerson = (r: any): Person => ({
  handle: r.handle, name: r.name, city: r.city, roles: r.roles, bio: r.bio, artists: r.artists, moods: r.moods, scenes: r.scenes, intent: r.intent,
  anthem: { title: r.anthem_title, artist: r.anthem_artist }, obsession: r.obsession, seed: r.seed, circles: r.circles, since: r.joined,
  demo: r.kind === "demo", discoverable: r.discoverable, suspended: r.status === "suspended", allowMessages: r.allow_messages,
  ...(r.anthem_url ? { anthemUrl: r.anthem_url, anthemProvider: r.anthem_provider } : {}),
  ...(r.available !== null ? { available: r.available } : {}),
  ...(r.rate_from !== null ? { rate: { from: r.rate_from, to: r.rate_to, unit: r.rate_unit } } : {}),
  ...(r.tracks?.length ? { tracks: r.tracks } : {}),
});

export const agoText = (d: Date | string) => {
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return "now"; if (s < 3600) return `${Math.floor(s / 60)}m`; if (s < 86400) return `${Math.floor(s / 3600)}h`; if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return new Date(d).toLocaleDateString("en-NG", { day: "numeric", month: "short" });
};
export const toDrop = (r: any): Drop => ({
  id: r.id, circle: r.circle, circleName: r.circle_name, by: r.by, title: r.title, artist: r.artist, note: r.note, saves: r.saves, saved: r.saved, mine: r.mine, demo: r.demo, kind: r.kind,
  ago: r.demo ? r.ago : agoText(r.created_at), createdAt: new Date(r.created_at).toISOString(), edited: !!r.edited_at,
  ...(r.link_url ? { url: r.link_url, provider: r.provider, providerName: providerName(r.provider) ?? undefined } : {}),
});

@Injectable()
export class Repo {
  constructor(@Inject(PG) private pg: Pool, @Inject(CONFIG) private cfg: Config) {}

  /** Visibility predicate for a user alias: active, real (or demo when enabled), optionally discoverable, and not blocked in either direction. */
  vis(alias: string, args: unknown[], viewer: string | null, listing: boolean) {
    args.push(this.cfg.demoData);
    let s = `${alias}.status = 'active' AND (${alias}.kind = 'real' OR $${args.length}::boolean)`;
    if (listing) s += ` AND ${alias}.discoverable`;
    if (viewer) { args.push(viewer); const v = `$${args.length}`; s += ` AND NOT EXISTS (SELECT 1 FROM social.blocks b WHERE (b.blocker = ${v} AND b.blocked = ${alias}.handle) OR (b.blocker = ${alias}.handle AND b.blocked = ${v}))`; }
    return s;
  }

  cities = async (): Promise<City[]> => (await this.pg.query("SELECT * FROM geo.cities ORDER BY name")).rows;
  artists = async (): Promise<Artist[]> => (await this.pg.query("SELECT id,name,scenes,popularity FROM soundprint.artists ORDER BY name")).rows;

  async people(f: { city?: string; role?: string } = {}, viewer: string | null = null): Promise<Person[]> {
    const a: unknown[] = [], w = [this.vis("u", a, viewer, true)];
    if (f.city) { a.push(f.city); w.push(`u.city = $${a.length}`); }
    if (f.role) { a.push(f.role); w.push(`$${a.length} = ANY(u.roles)`); }
    return (await this.pg.query(`${PERSON_SQL} WHERE ${w.join(" AND ")} ORDER BY u.handle`, a)).rows.map(toPerson);
  }
  async person(handle: string, viewer: string | null = null): Promise<Person | null> {
    const a: unknown[] = [handle]; const v = this.vis("u", a, viewer, false);
    const r = await this.pg.query(`${PERSON_SQL} WHERE u.handle = $1 AND ${v}`, a);
    return r.rows[0] ? toPerson(r.rows[0]) : null;
  }
  /** The caller's own profile, regardless of discoverability. */
  async own(handle: string): Promise<Person | null> { const r = await this.pg.query(`${PERSON_SQL} WHERE u.handle = $1`, [handle]); return r.rows[0] ? toPerson(r.rows[0]) : null; }

  private circleSql = `SELECT c.slug, c.name, c.city, c.sound, c.blurb, c.rules, c.seed, c.visibility,
      (SELECT count(*)::int FROM circles.members m JOIN identity.users u ON u.handle = m.handle WHERE m.circle = c.slug AND u.status = 'active' AND (u.kind = 'real' OR $1::boolean)) + CASE WHEN $1::boolean THEN c.demo_members ELSE 0 END AS members,
      CASE WHEN $1::boolean THEN c.next_event END AS next_event, CASE WHEN $1::boolean THEN c.lead END AS lead,
      EXISTS (SELECT 1 FROM circles.members m WHERE m.circle = c.slug AND m.handle = $2) AS joined FROM circles.circles c`;
  private toCircle = (r: any): Circle => ({ slug: r.slug, name: r.name, city: r.city, sound: r.sound, blurb: r.blurb, members: r.members, rules: r.rules, seed: r.seed, joined: r.joined, visibility: r.visibility, locked: r.visibility === "members" && !r.joined, ...(r.lead ? { lead: r.lead } : {}), ...(r.next_event ? { next: r.next_event } : {}) });
  async circles(viewer: string | null = null): Promise<Circle[]> { return (await this.pg.query(`${this.circleSql} ORDER BY members DESC, c.name`, [this.cfg.demoData, viewer])).rows.map(this.toCircle); }
  async circle(slug: string, viewer: string | null = null): Promise<Circle | null> { const r = await this.pg.query(`${this.circleSql} WHERE c.slug = $3`, [this.cfg.demoData, viewer, slug]); return r.rows[0] ? this.toCircle(r.rows[0]) : null; }
  async circleMembers(slug: string, viewer: string | null): Promise<Person[]> {
    const a: unknown[] = [slug]; const v = this.vis("u", a, viewer, true);
    return (await this.pg.query(`${PERSON_SQL} WHERE EXISTS (SELECT 1 FROM circles.members m WHERE m.circle = $1 AND m.handle = u.handle) AND ${v} ORDER BY u.handle`, a)).rows.map(toPerson);
  }

  /** Visible posts, newest first. A post is visible when it is not deleted, its author is visible to the viewer, and its Circle is public or the viewer is a member. */
  async posts(o: { circle?: string; viewer: string | null; id?: string; cursor?: string; limit?: number; savedOnly?: boolean }): Promise<{ items: Drop[]; nextCursor: string | null }> {
    const limit = Math.min(Math.max(o.limit ?? 20, 1), 50);
    const a: unknown[] = [this.cfg.demoData, o.viewer]; const v = this.vis("u", a, o.viewer, false);
    let where = `d.deleted_at IS NULL AND ${v} AND (c.visibility = 'public' OR EXISTS (SELECT 1 FROM circles.members m WHERE m.circle = c.slug AND m.handle = $2))`;
    if (o.circle) { a.push(o.circle); where += ` AND d.circle = $${a.length}`; }
    if (o.savedOnly) where += " AND EXISTS (SELECT 1 FROM social.saved_drops s2 WHERE s2.drop_id = d.id AND s2.handle = $2)";
    if (o.id) { a.push(o.id); where += ` AND d.id = $${a.length}`; }
    if (o.cursor) { const [t, id] = o.cursor.split("|"); a.push(t, id); where += ` AND (d.created_at, d.id) < ($${a.length - 1}::timestamptz, $${a.length})`; }
    a.push(limit + 1);
    const r = await this.pg.query(
      `SELECT d.id, d.circle, c.name AS circle_name, d.by, d.title, d.artist, d.note, d.ago, d.kind, d.link_url, d.provider, d.created_at, d.edited_at, (u.kind = 'demo') AS demo,
         (CASE WHEN $1::boolean THEN d.demo_saves ELSE 0 END + (SELECT count(*)::int FROM social.saved_drops s WHERE s.drop_id = d.id)) AS saves,
         EXISTS (SELECT 1 FROM social.saved_drops s WHERE s.drop_id = d.id AND s.handle = $2) AS saved, COALESCE(d.by = $2, false) AS mine
       FROM circles.drops d JOIN circles.circles c ON c.slug = d.circle JOIN identity.users u ON u.handle = d.by WHERE ${where} ORDER BY d.created_at DESC, d.id DESC LIMIT $${a.length}`, a);
    const page = r.rows.slice(0, limit); const last = page[page.length - 1];
    return { items: page.map(toDrop), nextCursor: r.rows.length > limit && last ? `${new Date(last.created_at).toISOString()}|${last.id}` : null };
  }
  async drops(circle: string | undefined, viewer: string | null): Promise<Drop[]> { return (await this.posts({ circle, viewer, limit: 50 })).items; }
  /** Is the viewer a member of this Circle? */
  async isMember(slug: string, handle: string | null) { return !!handle && !!(await this.pg.query("SELECT 1 FROM circles.members WHERE circle = $1 AND handle = $2", [slug, handle])).rowCount; }

  async opportunities(viewer: string | null): Promise<Opportunity[]> {
    const a: unknown[] = []; const v = this.vis("u", a, viewer, false);
    a.push(viewer); const me = `$${a.length}`;
    const r = await this.pg.query(
      `SELECT o.id, o.kind, o.title, o.city, COALESCE(to_char(o.event_date, 'Dy DD Mon'), o.date) AS date, o.fee_min, o.fee_max, o.by, o.wants, o.blurb, o.status, (u.kind = 'demo') AS demo,
         (CASE WHEN u.kind = 'demo' THEN o.demo_applicants ELSE 0 END + (SELECT count(*)::int FROM opps.applications x WHERE x.opportunity_id = o.id AND x.status <> 'withdrawn')) AS applicants,
         (o.by = ${me}) AS mine, (SELECT json_build_object('id', x.id, 'status', x.status) FROM opps.applications x WHERE x.opportunity_id = o.id AND x.applicant = ${me}) AS my_application
       FROM opps.opportunities o JOIN identity.users u ON u.handle = o.by
       WHERE ${v} AND (o.by = ${me} OR (o.status = 'open' AND (o.event_date IS NULL OR o.event_date >= current_date)))
       ORDER BY (o.by = ${me}) DESC, o.event_date NULLS LAST, o.created_at DESC`, a);
    return r.rows.map((x: any) => ({ id: x.id, kind: x.kind, title: x.title, city: x.city, date: x.date, feeMin: x.fee_min, feeMax: x.fee_max, by: x.by, wants: x.wants, applicants: x.applicants, blurb: x.blurb, status: x.status, mine: x.mine, demo: x.demo, ...(x.my_application ? { myApplication: x.my_application } : {}) }));
  }
}
