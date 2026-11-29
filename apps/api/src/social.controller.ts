import { BadRequestException, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, Put, UseGuards } from "@nestjs/common";
import { Pool } from "pg";
import { AuthCtx } from "./auth.service";
import { CurrentAuth, ProfileGuard } from "./auth.guard";
import { PG } from "./db/db.module";
import { Repo } from "./repo";
import { Notifier } from "./notifier.service";

@Controller("v1")
@UseGuards(ProfileGuard)
export class SocialController {
  constructor(@Inject(PG) private pg: Pool, private repo: Repo, private notifier: Notifier) {}

  // ---- follows
  @Get("me/following") async following(@CurrentAuth() a: AuthCtx) { return (await this.pg.query("SELECT followee FROM social.follows WHERE follower=$1", [a.handle])).rows.map((r) => r.followee); }
  @Put("people/:handle/follow") @HttpCode(204)
  async follow(@CurrentAuth() a: AuthCtx, @Param("handle") h: string) {
    if (h === a.handle) throw new BadRequestException("cannot_follow_self");
    if (!(await this.repo.person(h, a.handle))) throw new NotFoundException();
    await this.pg.query("INSERT INTO social.follows(follower, followee) VALUES($1,$2) ON CONFLICT DO NOTHING", [a.handle, h]);
    await this.notifier.notify({ recipient: h, actor: a.handle, category: "social", type: "follow", title: `${await this.notifier.name(a.handle!)} followed you`, link: `/u/${a.handle}`, resourceType: "user", resourceId: a.handle!, dedupeKey: `follow:${a.handle}` }); // dedupe: unfollow + refollow does not re-notify
  }
  @Delete("people/:handle/follow") @HttpCode(204)
  async unfollow(@CurrentAuth() a: AuthCtx, @Param("handle") h: string) { await this.pg.query("DELETE FROM social.follows WHERE follower=$1 AND followee=$2", [a.handle, h]); }

  // ---- circle membership
  @Get("me/circles") async myCircles(@CurrentAuth() a: AuthCtx) { return (await this.pg.query("SELECT circle FROM circles.members WHERE handle=$1", [a.handle])).rows.map((r) => r.circle); }
  @Put("circles/:slug/membership") @HttpCode(204)
  async join(@CurrentAuth() a: AuthCtx, @Param("slug") slug: string) {
    if (!(await this.repo.circle(slug, a.handle))) throw new NotFoundException();
    await this.pg.query("INSERT INTO circles.members(circle, handle) VALUES($1,$2) ON CONFLICT DO NOTHING", [slug, a.handle]);
  }
  @Delete("circles/:slug/membership") @HttpCode(204)
  async leave(@CurrentAuth() a: AuthCtx, @Param("slug") slug: string) { await this.pg.query("DELETE FROM circles.members WHERE circle=$1 AND handle=$2", [slug, a.handle]); }

  // ---- saved discoveries
  @Get("me/saves") async saves(@CurrentAuth() a: AuthCtx) { return (await this.repo.posts({ viewer: a.handle, savedOnly: true, limit: 50 })).items; }
  @Put("drops/:id/save") @HttpCode(204)
  async save(@CurrentAuth() a: AuthCtx, @Param("id") id: string) {
    if (!(await this.repo.posts({ id, viewer: a.handle, limit: 1 })).items.length) throw new NotFoundException(); // respects Circle privacy and deletion
    await this.pg.query("INSERT INTO social.saved_drops(handle, drop_id) VALUES($1,$2) ON CONFLICT DO NOTHING", [a.handle, id]);
  }
  @Delete("drops/:id/save") @HttpCode(204)
  async unsave(@CurrentAuth() a: AuthCtx, @Param("id") id: string) { await this.pg.query("DELETE FROM social.saved_drops WHERE handle=$1 AND drop_id=$2", [a.handle, id]); }

  // ---- blocks
  @Get("me/blocks") async blocks(@CurrentAuth() a: AuthCtx) {
    return (await this.pg.query("SELECT u.handle, u.name, u.seed FROM social.blocks b JOIN identity.users u ON u.handle = b.blocked WHERE b.blocker=$1 ORDER BY b.created_at DESC", [a.handle])).rows;
  }
  @Put("people/:handle/block") @HttpCode(204)
  async block(@CurrentAuth() a: AuthCtx, @Param("handle") h: string) {
    if (h === a.handle) throw new BadRequestException("cannot_block_self");
    if (!(await this.pg.query("SELECT 1 FROM identity.users WHERE handle=$1", [h])).rowCount) throw new NotFoundException();
    const c = await this.pg.connect();
    try {
      await c.query("BEGIN");
      await c.query("INSERT INTO social.blocks(blocker, blocked) VALUES($1,$2) ON CONFLICT DO NOTHING", [a.handle, h]);
      await c.query("DELETE FROM social.follows WHERE (follower=$1 AND followee=$2) OR (follower=$2 AND followee=$1)", [a.handle, h]);
      await c.query("UPDATE bookings.requests SET status='cancelled', responded_at=now() WHERE status='pending' AND ((requester=$1 AND handle=$2) OR (requester=$2 AND handle=$1))", [a.handle, h]);
      await c.query("UPDATE opps.applications x SET status='declined', updated_at=now() FROM opps.opportunities o WHERE x.opportunity_id=o.id AND x.status IN ('applied','shortlisted') AND ((o.by=$1 AND x.applicant=$2) OR (o.by=$2 AND x.applicant=$1))", [a.handle, h]);
      await c.query("COMMIT");
    } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
  }
  @Delete("people/:handle/block") @HttpCode(204)
  async unblock(@CurrentAuth() a: AuthCtx, @Param("handle") h: string) { await this.pg.query("DELETE FROM social.blocks WHERE blocker=$1 AND blocked=$2", [a.handle, h]); }
}
