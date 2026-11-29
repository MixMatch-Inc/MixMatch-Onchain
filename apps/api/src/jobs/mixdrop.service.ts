import { Inject, Injectable, Logger } from "@nestjs/common";
import { compat } from "@mixmatch/contracts";
import { Pool } from "pg";
import { PG } from "../db/db.module";
import { Notifier } from "../notifier.service";
import { Repo } from "../repo";

/** Releases are Fridays 18:00 West Africa Time (UTC+1, no DST). Returns the release date (YYYY-MM-DD, WAT) of the most recent release at or before `now`. */
export function weekStartWAT(now: Date): string {
  const t = new Date(now.getTime() + 3600_000); // shift to WAT, then read UTC fields
  let back = (t.getUTCDay() - 5 + 7) % 7;
  if (back === 0 && t.getUTCHours() < 18) back = 7;
  const d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() - back));
  return d.toISOString().slice(0, 10);
}
export type DropItem = { type: "track"; dropId: string; reason: string } | { type: "person"; handle: string; score: number; reason: string } | { type: "circle"; slug: string; reason: string } | { type: "gig"; id: string; reason: string } | { type: "artist"; name: string; reason: string };
export const MAX_DELIVERY_ATTEMPTS = 6;

@Injectable()
export class MixDrops {
  private log = new Logger("MixDrop");
  constructor(@Inject(PG) private pg: Pool, private repo: Repo, private notifier: Notifier) {}

  /** Builds the item list from the member's Soundprint, Circles and Discover data. Never invents data: with too little signal it falls back to a clearly labelled starter collection. */
  async build(handle: string): Promise<{ items: DropItem[]; personalised: boolean }> {
    const [me, artists] = await Promise.all([this.repo.own(handle), this.repo.artists()]);
    if (!me) return { items: [], personalised: false };
    const items: DropItem[] = [];
    const joined = new Set(me.circles);
    const posts = (await this.repo.posts({ viewer: handle, limit: 50 })).items.filter((p) => p.by !== handle && p.kind !== "note" && (p.demo || Date.now() - new Date(p.createdAt ?? 0).getTime() < 45 * 86400_000));
    const rank = (p: typeof posts[number]) => (joined.has(p.circle) ? 1000 : 0) + p.saves;
    const perArtist = new Map<string, number>();
    for (const p of [...posts].sort((a, b) => rank(b) - rank(a))) {
      if (items.filter((i) => i.type === "track").length >= 5) break;
      const key = p.artist.toLowerCase(); if ((perArtist.get(key) ?? 0) >= 2) continue; perArtist.set(key, (perArtist.get(key) ?? 0) + 1);
      items.push({ type: "track", dropId: p.id, reason: joined.has(p.circle) ? `Shared in ${p.circleName}, a Circle you're in` : `Popular in ${p.circleName}` });
    }
    const ranked = (await this.repo.people({}, handle)).filter((p) => p.handle !== handle).map((p) => ({ p, c: compat(me, p, artists) })).sort((a, b) => b.c.score - a.c.score);
    if (ranked[0] && ranked[0].c.score >= 20) items.push({ type: "person", handle: ranked[0].p.handle, score: ranked[0].c.score, reason: ranked[0].c.reasons.join(" · ") || "Similar taste" });
    const circle = (await this.repo.circles(handle)).find((c) => !c.joined && c.visibility === "public" && (c.city === me.city || me.scenes.some((s) => c.sound.toLowerCase().includes(s.toLowerCase()))));
    if (circle) items.push({ type: "circle", slug: circle.slug, reason: `${circle.sound} in ${circle.city === me.city ? "your city" : "Nigeria"}` });
    const gig = (await this.repo.opportunities(handle)).find((g) => !g.mine && g.status === "open" && g.wants.some((w) => me.roles.includes(w)));
    if (gig) items.push({ type: "gig", id: gig.id, reason: `Looking for ${gig.wants.join(" or ")}` });
    const personalised = items.some((i) => i.type === "track" || i.type === "person");
    if (!items.some((i) => i.type === "track")) { // starter fallback: artists from the member's own scenes that they haven't listed
      const mine = new Set(me.artists);
      for (const a of artists) { if (items.filter((i) => i.type === "artist").length >= 3) break; if (!mine.has(a.name) && a.scenes.some((s) => me.scenes.includes(s))) items.push({ type: "artist", name: a.name, reason: `Same scene as your Soundprint: ${a.scenes.find((s) => me.scenes.includes(s))}` }); }
    }
    return { items, personalised };
  }

  /** Idempotent: (handle, week_start) is unique, so concurrent or repeated runs create exactly one edition. */
  async ensureEdition(handle: string, week: string): Promise<{ id: string; created: boolean } | null> {
    const ex = (await this.pg.query("SELECT id FROM mixdrop.editions WHERE handle = $1 AND week_start = $2", [handle, week])).rows[0];
    if (ex) return { id: ex.id, created: false };
    const { items, personalised } = await this.build(handle);
    if (items.length === 0) return null;
    const r = await this.pg.query("INSERT INTO mixdrop.editions(handle, week_start, items, personalised) VALUES($1,$2,$3,$4) ON CONFLICT (handle, week_start) DO NOTHING RETURNING id", [handle, week, JSON.stringify(items), personalised]);
    if (!r.rowCount) return { id: (await this.pg.query("SELECT id FROM mixdrop.editions WHERE handle=$1 AND week_start=$2", [handle, week])).rows[0].id, created: false };
    return { id: r.rows[0].id, created: true };
  }

  async generateDue(now = new Date(), only?: string): Promise<{ week: string; created: number }> {
    const week = weekStartWAT(now);
    const users = (await this.pg.query(
      `SELECT u.handle FROM identity.users u JOIN soundprint.prints p USING (handle) WHERE u.kind = 'real' AND u.status = 'active' AND cardinality(p.artists) > 0 ${only ? "AND u.handle = $2" : ""}
         AND NOT EXISTS (SELECT 1 FROM mixdrop.editions e WHERE e.handle = u.handle AND e.week_start = $1) ORDER BY u.handle LIMIT 500`, only ? [week, only] : [week])).rows;
    let created = 0;
    for (const u of users) { try { if ((await this.ensureEdition(u.handle, week))?.created) created++; } catch (e) { this.log.error(`edition for ${u.handle} failed: ${(e as Error).message}`); } }
    return { week, created };
  }

  /** Notification delivery is separate from generation so a failure retries without regenerating or duplicating anything. */
  async deliverPending(): Promise<{ delivered: number; failed: number }> {
    const due = (await this.pg.query("SELECT id, handle, week_start::text AS week FROM mixdrop.editions WHERE delivered_at IS NULL AND delivery_attempts < $1 ORDER BY generated_at LIMIT 200", [MAX_DELIVERY_ATTEMPTS])).rows;
    let delivered = 0, failed = 0;
    for (const e of due) {
      try {
        await this.pg.query("UPDATE mixdrop.editions SET delivery_attempts = delivery_attempts + 1 WHERE id = $1", [e.id]);
        await this.notifier.notify({ recipient: e.handle, category: "mixdrop", type: "mixdrop", title: "Your Mix Drop is ready", body: "Seven picks from your Circles, plus someone worth meeting.", link: `/drop/${e.week}`, resourceType: "mixdrop", resourceId: e.week, dedupeKey: `mixdrop:${e.week}` });
        await this.pg.query("UPDATE mixdrop.editions SET delivered_at = now(), last_error = NULL WHERE id = $1", [e.id]); delivered++;
      } catch (err) { failed++; await this.pg.query("UPDATE mixdrop.editions SET last_error = $2 WHERE id = $1", [e.id, String((err as Error).message).slice(0, 150)]); }
    }
    return { delivered, failed };
  }

  /** Resolves stored references against live data and the viewer's visibility, dropping anything that is gone, hidden or blocked. */
  async view(handle: string, week: string) {
    const e = (await this.pg.query("SELECT week_start::text AS week, items, personalised, generated_at FROM mixdrop.editions WHERE handle = $1 AND week_start = $2", [handle, week])).rows[0];
    if (!e) return null;
    const out: any[] = [];
    for (const it of e.items as DropItem[]) {
      if (it.type === "track") { const p = (await this.repo.posts({ id: it.dropId, viewer: handle, limit: 1 })).items[0]; if (p) out.push({ ...it, post: p }); }
      else if (it.type === "person") { const p = await this.repo.person(it.handle, handle); if (p) out.push({ ...it, person: { handle: p.handle, name: p.name, seed: p.seed, city: p.city, roles: p.roles, demo: p.demo } }); }
      else if (it.type === "circle") { const c = await this.repo.circle(it.slug, handle); if (c && c.visibility === "public") out.push({ ...it, circle: { slug: c.slug, name: c.name, blurb: c.blurb, seed: c.seed, joined: c.joined } }); }
      else if (it.type === "gig") { const g = (await this.repo.opportunities(handle)).find((x) => x.id === it.id && x.status === "open"); if (g) out.push({ ...it, gig: g }); }
      else out.push(it);
    }
    return { weekStart: e.week, personalised: e.personalised, generatedAt: e.generated_at, items: out };
  }
  async list(handle: string) { return (await this.pg.query("SELECT week_start::text AS \"weekStart\", personalised, jsonb_array_length(items)::int AS count, generated_at AS \"generatedAt\" FROM mixdrop.editions WHERE handle = $1 ORDER BY week_start DESC LIMIT 52", [handle])).rows; }
}
