import { Controller, Get, Inject, NotFoundException, Param, Query, ServiceUnavailableException } from "@nestjs/common";
import { Pool } from "pg";
import { PG } from "./db/db.module";
import { AuthCtx } from "./auth.service";
import { OptionalAuth } from "./auth.guard";
import { Repo } from "./repo";

@Controller()
export class CatalogController {
  constructor(private repo: Repo, @Inject(PG) private pg: Pool) {}
  /** Liveness: the process is up. */
  @Get("health") health() { return { ok: true }; }
  /** Readiness: the database answers. Use this for load-balancer / orchestrator readiness probes. */
  @Get("ready") async ready() { try { await this.pg.query("SELECT 1"); return { ok: true }; } catch { throw new ServiceUnavailableException("database_unavailable"); } }
  @Get("v1/cities") cities() { return this.repo.cities(); }
  @Get("v1/artists") artists() { return this.repo.artists(); }
  @Get("v1/people") people(@OptionalAuth() a: AuthCtx | null, @Query("city") city?: string, @Query("role") role?: string) { return this.repo.people({ city, role }, a?.handle ?? null); }
  @Get("v1/people/:handle") async person(@OptionalAuth() a: AuthCtx | null, @Param("handle") h: string) { const p = await this.repo.person(h, a?.handle ?? null); if (!p) throw new NotFoundException(); return p; }
  @Get("v1/circles") circles(@OptionalAuth() a: AuthCtx | null) { return this.repo.circles(a?.handle ?? null); }
  @Get("v1/circles/:slug") async circle(@OptionalAuth() a: AuthCtx | null, @Param("slug") s: string) {
    const v = a?.handle ?? null;
    const c = await this.repo.circle(s, v); if (!c) throw new NotFoundException();
    if (c.locked) return { circle: c, drops: [], nextCursor: null, members: [], lead: null, locked: true, canPost: false }; // members-only: no content or member list for outsiders
    const [page, members] = await Promise.all([this.repo.posts({ circle: s, viewer: v, limit: 20 }), this.repo.circleMembers(s, v)]);
    return { circle: c, drops: page.items, nextCursor: page.nextCursor, members, lead: c.lead ? members.find((p) => p.handle === c.lead) ?? (await this.repo.person(c.lead, v)) : null, locked: false, canPost: !!c.joined };
  }
  @Get("v1/drops") drops(@OptionalAuth() a: AuthCtx | null) { return this.repo.drops(undefined, a?.handle ?? null); }
}
