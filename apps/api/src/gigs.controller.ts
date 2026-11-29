import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from "@nestjs/common";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from "class-validator";
import { Pool } from "pg";
import { POSTER_TRANSITIONS, WITHDRAWABLE } from "@mixmatch/contracts";
import { AuthCtx } from "./auth.service";
import { CurrentAuth, OptionalAuth, ProfileGuard } from "./auth.guard";
import { PG } from "./db/db.module";
import { RateLimit } from "./ratelimit.service";
import { Repo } from "./repo";
import { Notifier } from "./notifier.service";
import { ROLES, assertFutureDate, isPgUnique } from "./validators";

class GigDto {
  @IsIn(["DJ set", "Feature", "Session", "Performance"]) kind: string;
  @IsString() @Length(3, 100) title: string;
  @IsString() @Length(2, 40) city: string;
  @IsString() eventDate: string;
  @IsInt() @Min(0) @Max(100_000_000) feeMin: number;
  @IsInt() @Min(0) @Max(100_000_000) feeMax: number;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(4) @IsIn(ROLES as unknown as string[], { each: true }) wants: string[];
  @IsString() @MaxLength(600) blurb: string;
}
class ApplyDto { @IsString() @Length(1, 600) note: string; @IsOptional() @IsInt() @Min(0) @Max(100_000_000) ask?: number; }
class StatusDto { @IsIn(["shortlisted", "accepted", "declined"]) status: "shortlisted" | "accepted" | "declined"; }
class GigStatusDto { @IsIn(["open", "closed", "filled"]) status: "open" | "closed" | "filled"; }

@Controller("v1")
export class GigsController {
  constructor(@Inject(PG) private pg: Pool, private repo: Repo, private rl: RateLimit, private notifier: Notifier) {}

  @Get("opportunities") list(@OptionalAuth() a: AuthCtx | null) { return this.repo.opportunities(a?.handle ?? null); }

  @Post("opportunities") @HttpCode(201) @UseGuards(ProfileGuard)
  async create(@CurrentAuth() a: AuthCtx, @Body() b: GigDto) {
    assertFutureDate(b.eventDate, 548);
    if (b.feeMax < b.feeMin) throw new BadRequestException("fee_range_invalid");
    if (!(await this.pg.query("SELECT 1 FROM geo.cities WHERE slug=$1", [b.city])).rowCount) throw new BadRequestException("city_invalid");
    await this.rl.enforce(`gig:${a.accountId}`, 10, 86400);
    const r = await this.pg.query("INSERT INTO opps.opportunities(id,kind,title,city,date,event_date,fee_min,fee_max,by,wants,blurb) VALUES(gen_random_uuid()::text,$1,$2,$3,'',$4,$5,$6,$7,$8,$9) RETURNING id",
      [b.kind, b.title.trim(), b.city, b.eventDate, b.feeMin, b.feeMax, a.handle, b.wants, b.blurb.trim()]);
    return { id: r.rows[0].id };
  }

  /** Poster only: open / close / mark filled. */
  @Post("opportunities/:id/status") @HttpCode(200) @UseGuards(ProfileGuard)
  async setStatus(@CurrentAuth() a: AuthCtx, @Param("id") id: string, @Body() b: GigStatusDto) {
    const r = await this.pg.query("UPDATE opps.opportunities SET status=$3 WHERE id=$1 AND by=$2 RETURNING id", [id, a.handle, b.status]);
    if (!r.rowCount) throw new NotFoundException();
    return { ok: true };
  }

  @Post("opportunities/:id/applications") @HttpCode(201) @UseGuards(ProfileGuard)
  async apply(@CurrentAuth() a: AuthCtx, @Param("id") id: string, @Body() b: ApplyDto) {
    const g = (await this.repo.opportunities(a.handle)).find((x) => x.id === id); // visibility (blocks/suspension/demo) is applied here
    if (!g) throw new NotFoundException();
    if (g.by === a.handle) throw new BadRequestException("cannot_apply_to_own_gig");
    if (g.status !== "open") throw new ConflictException("gig_closed");
    const mine = await this.repo.own(a.handle!);
    if (!mine || !g.wants.some((w) => mine.roles.includes(w))) throw new ConflictException("role_mismatch");
    await this.rl.enforce(`apply:${a.accountId}`, 20, 86400);
    try {
      const r = await this.pg.query("INSERT INTO opps.applications(opportunity_id, applicant, note, ask) VALUES($1,$2,$3,$4) RETURNING id", [id, a.handle, b.note.trim(), b.ask ?? null]);
      await this.notifier.notify({ recipient: g.by, actor: a.handle, category: "gigs", type: "application", title: `${await this.notifier.name(a.handle!)} applied to “${g.title}”`, link: "/opportunities", resourceType: "application", resourceId: r.rows[0].id, dedupeKey: `app:${r.rows[0].id}` });
      return { id: r.rows[0].id };
    } catch (e) { if (isPgUnique(e)) throw new ConflictException("already_applied"); throw e; }
  }

  @Get("me/applications") @UseGuards(ProfileGuard)
  async mine(@CurrentAuth() a: AuthCtx) {
    const r = await this.pg.query(`SELECT x.id, x.status, x.note, x.ask, x.created_at, o.id gig_id, o.title, o.kind, o.city, COALESCE(to_char(o.event_date,'Dy DD Mon'), o.date) date, o.status gig_status, o.by
      FROM opps.applications x JOIN opps.opportunities o ON o.id = x.opportunity_id WHERE x.applicant=$1 ORDER BY x.created_at DESC`, [a.handle]);
    return r.rows.map((x: any) => ({ id: x.id, status: x.status, note: x.note, ask: x.ask, createdAt: x.created_at, gig: { id: x.gig_id, title: x.title, kind: x.kind, city: x.city, date: x.date, status: x.gig_status, by: x.by } }));
  }

  /** Poster only. Everyone else (including applicants) gets 404. */
  @Get("opportunities/:id/applications") @UseGuards(ProfileGuard)
  async forGig(@CurrentAuth() a: AuthCtx, @Param("id") id: string) {
    if (!(await this.pg.query("SELECT 1 FROM opps.opportunities WHERE id=$1 AND by=$2", [id, a.handle])).rowCount) throw new NotFoundException();
    const r = await this.pg.query(`SELECT x.id, x.status, x.note, x.ask, x.created_at, u.handle, u.name, u.seed, u.city, u.roles, COALESCE(p.scenes,'{}') scenes
      FROM opps.applications x JOIN identity.users u ON u.handle = x.applicant LEFT JOIN soundprint.prints p ON p.handle = u.handle
      WHERE x.opportunity_id=$1 AND x.status <> 'withdrawn' AND u.status='active' ORDER BY x.created_at`, [id]);
    return r.rows.map((x: any) => ({ id: x.id, status: x.status, note: x.note, ask: x.ask, createdAt: x.created_at, applicant: { handle: x.handle, name: x.name, seed: x.seed, city: x.city, roles: x.roles, scenes: x.scenes } }));
  }

  /** Poster-driven transitions, validated against the state machine in contracts. */
  @Post("applications/:id/status") @HttpCode(200) @UseGuards(ProfileGuard)
  async transition(@CurrentAuth() a: AuthCtx, @Param("id", ParseUUIDPipe) id: string, @Body() b: StatusDto) {
    const x = await this.pg.query("SELECT x.status, x.applicant, o.title FROM opps.applications x JOIN opps.opportunities o ON o.id = x.opportunity_id WHERE x.id=$1 AND o.by=$2", [id, a.handle]);
    if (!x.rowCount) throw new NotFoundException();
    if (!(POSTER_TRANSITIONS[x.rows[0].status] ?? []).includes(b.status)) throw new ConflictException(`invalid_transition:${x.rows[0].status}->${b.status}`);
    const u = await this.pg.query("UPDATE opps.applications SET status=$2, updated_at=now() WHERE id=$1 AND status=$3 RETURNING id", [id, b.status, x.rows[0].status]);
    if (!u.rowCount) throw new ConflictException("state_changed");
    await this.notifier.notify({ recipient: x.rows[0].applicant, actor: a.handle, category: "gigs", type: "application_status", title: `Your application to “${x.rows[0].title}” was ${b.status}`, link: "/opportunities", resourceType: "application", resourceId: id, dedupeKey: `app:${id}:${b.status}` });
    return { ok: true, status: b.status };
  }

  @Post("applications/:id/withdraw") @HttpCode(200) @UseGuards(ProfileGuard)
  async withdraw(@CurrentAuth() a: AuthCtx, @Param("id", ParseUUIDPipe) id: string) {
    const x = await this.pg.query("SELECT x.status, o.by, o.title FROM opps.applications x JOIN opps.opportunities o ON o.id = x.opportunity_id WHERE x.id=$1 AND x.applicant=$2", [id, a.handle]);
    if (!x.rowCount) throw new NotFoundException();
    if (!WITHDRAWABLE.includes(x.rows[0].status)) throw new ConflictException(`invalid_transition:${x.rows[0].status}->withdrawn`);
    await this.pg.query("UPDATE opps.applications SET status='withdrawn', updated_at=now() WHERE id=$1 AND applicant=$2", [id, a.handle]);
    await this.notifier.notify({ recipient: x.rows[0].by, actor: a.handle, category: "gigs", type: "application_withdrawn", title: `${await this.notifier.name(a.handle!)} withdrew from “${x.rows[0].title}”`, link: "/opportunities", resourceType: "application", resourceId: id, dedupeKey: `app:${id}:withdrawn` });
    return { ok: true };
  }
}
