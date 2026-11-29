import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Inject, Patch, Post, Put, Res, UseGuards } from "@nestjs/common";
import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, MaxLength, Min, ValidateNested } from "class-validator";
import type { Response } from "express";
import { Pool } from "pg";
import { AuthCtx, AuthService } from "./auth.service";
import { AuthGuard, CurrentAuth, ProfileGuard } from "./auth.guard";
import { CONFIG, Config } from "./config";
import { PG } from "./db/db.module";
import { Repo } from "./repo";
import { HANDLE_RE, INTENTS, MOODS, RESERVED_HANDLES, ROLES, isPgUnique } from "./validators";
import { parseMusicLink } from "@mixmatch/contracts";
import { MixDrops, weekStartWAT } from "./jobs/mixdrop.service";
import { RateLimit } from "./ratelimit.service";

class RateDto { @IsInt() @Min(0) @Max(100_000_000) from: number; @IsInt() @Min(0) @Max(100_000_000) to: number; @IsString() @Length(1, 40) unit: string; }
class ProfileBase {
  @IsString() @Length(1, 60) name: string;
  @IsString() @Length(2, 40) city: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(3) @IsIn(ROLES as unknown as string[], { each: true }) roles: string[];
  @IsString() @MaxLength(280) bio: string;
  @IsOptional() @IsBoolean() available?: boolean;
  @IsOptional() @ValidateNested() @Type(() => RateDto) rate?: RateDto;
  @IsOptional() @IsBoolean() discoverable?: boolean;
  @IsOptional() @IsBoolean() allowMessages?: boolean;
}
class CreateProfileDto extends ProfileBase { @IsString() @Matches(HANDLE_RE) handle: string; }
class SoundprintDto {
  @IsArray() @ArrayMinSize(5) @ArrayMaxSize(12) @IsString({ each: true }) artists: string[];
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(8) @IsIn(MOODS as unknown as string[], { each: true }) moods: string[];
  @IsArray() @ArrayMaxSize(4) @IsIn(INTENTS as unknown as string[], { each: true }) intent: string[];
  @IsString() @MaxLength(80) anthemTitle: string;
  @IsString() @MaxLength(80) anthemArtist: string;
  @IsString() @MaxLength(140) obsession: string;
  @IsOptional() @IsString() @MaxLength(500) anthemUrl?: string;
}
class DeleteDto { @IsString() confirm: string; }

@Controller("v1/me")
@UseGuards(AuthGuard)
export class MeController {
  constructor(@Inject(PG) private pg: Pool, private repo: Repo, private auth: AuthService, @Inject(CONFIG) private cfg: Config, private mixdrops: MixDrops, private rl: RateLimit) {}

  @Get()
  async me(@CurrentAuth() a: AuthCtx) {
    const profile = a.handle ? await this.repo.own(a.handle) : null;
    return { account: { email: a.email, isStaff: a.isStaff }, profile };
  }

  @Post("profile")
  async create(@CurrentAuth() a: AuthCtx, @Body() b: CreateProfileDto) {
    if (a.handle) throw new ConflictException("profile_exists");
    if (RESERVED_HANDLES.has(b.handle)) throw new BadRequestException("handle_reserved");
    if (!(await this.pg.query("SELECT 1 FROM geo.cities WHERE slug=$1", [b.city])).rowCount) throw new BadRequestException("city_invalid");
    this.checkRate(b);
    const c = await this.pg.connect();
    try {
      await c.query("BEGIN");
      await c.query(`INSERT INTO identity.users(handle,name,city,roles,bio,available,rate_from,rate_to,rate_unit,seed,joined,kind,account_id,discoverable)
                     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,to_char(now(),'Mon YYYY'),'real',$11,$12)`,
        [b.handle, b.name.trim(), b.city, b.roles, b.bio.trim(), b.available ?? null, b.rate?.from ?? null, b.rate?.to ?? null, b.rate?.unit ?? null, Math.floor(Math.random() * 100000), a.accountId, b.discoverable ?? true]);
      await c.query("INSERT INTO soundprint.prints(handle, artists, moods, scenes) VALUES($1,'{}','{}','{}')", [b.handle]);
      await c.query("COMMIT");
    } catch (e) { await c.query("ROLLBACK"); if (isPgUnique(e)) throw new ConflictException("handle_taken"); throw e; } finally { c.release(); }
    return this.repo.own(b.handle);
  }

  @Patch("profile") @UseGuards(ProfileGuard)
  async update(@CurrentAuth() a: AuthCtx, @Body() b: ProfileBase) {
    if (!(await this.pg.query("SELECT 1 FROM geo.cities WHERE slug=$1", [b.city])).rowCount) throw new BadRequestException("city_invalid");
    this.checkRate(b);
    await this.pg.query(`UPDATE identity.users SET name=$2, city=$3, roles=$4, bio=$5, available=$6, rate_from=$7, rate_to=$8, rate_unit=$9, discoverable=$10, allow_messages=$12, updated_at=now() WHERE handle=$1 AND account_id=$11`,
      [a.handle, b.name.trim(), b.city, b.roles, b.bio.trim(), b.available ?? null, b.rate?.from ?? null, b.rate?.to ?? null, b.rate?.unit ?? null, b.discoverable ?? true, a.accountId, b.allowMessages ?? true]);
    return this.repo.own(a.handle!);
  }
  private checkRate(b: ProfileBase) { if (b.rate && b.rate.to < b.rate.from) throw new BadRequestException("rate_range_invalid"); }

  /** Scenes are derived from the server's artist catalogue; the client never supplies them. */
  @Put("soundprint") @UseGuards(ProfileGuard)
  async soundprint(@CurrentAuth() a: AuthCtx, @Body() b: SoundprintDto) {
    const names = Array.from(new Set(b.artists.map((x) => x.trim())));
    const cat = await this.pg.query("SELECT name, scenes FROM soundprint.artists WHERE name = ANY($1)", [names]);
    if (cat.rowCount !== names.length) throw new BadRequestException("unknown_artist");
    const freq = new Map<string, number>();
    for (const r of cat.rows) for (const s of r.scenes) freq.set(s, (freq.get(s) ?? 0) + 1);
    const scenes = [...freq.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4).map(([s]) => s);
    let anthemUrl: string | null = null, anthemProvider: string | null = null;
    if (b.anthemUrl && b.anthemUrl.trim()) { const l = parseMusicLink(b.anthemUrl); if (!l.ok) throw new BadRequestException(`link_${l.reason}`); anthemUrl = l.url; anthemProvider = l.provider; }
    await this.pg.query(
      `INSERT INTO soundprint.prints(handle, artists, moods, scenes, intent, anthem_title, anthem_artist, obsession, anthem_url, anthem_provider) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (handle) DO UPDATE SET artists=$2, moods=$3, scenes=$4, intent=$5, anthem_title=$6, anthem_artist=$7, obsession=$8, anthem_url=$9, anthem_provider=$10, updated_at=now()`,
      [a.handle, names, Array.from(new Set(b.moods)), scenes, Array.from(new Set(b.intent)), b.anthemTitle.trim(), b.anthemArtist.trim(), b.obsession.trim(), anthemUrl, anthemProvider]);
    // First Mix Drop right away (a starter edition when there is little data); it is already "seen", so no notification.
    const ed = await this.mixdrops.ensureEdition(a.handle!, weekStartWAT(new Date())).catch(() => null);
    if (ed?.created) await this.pg.query("UPDATE mixdrop.editions SET delivered_at = now() WHERE id = $1", [ed.id]);
    return this.repo.own(a.handle!);
  }

  /**
   * Data portability. JSON, `schemaVersion: 1`, generated on the fly (nothing is stored, so there is nothing to expire).
   * Included: your account and profile, Soundprint, preferences, posts, follows, memberships, saves, blocks, your messages (only the ones YOU sent),
   * correspondence addressed to you (booking inquiries, application status), gigs and applications you own, notifications, Mix Drops, reports you filed,
   * moderation decisions about you and your appeals, and your sign-in devices. Excluded: anything other members wrote in conversations, other members' emails
   * or private settings, and applicants' notes on your gigs.
   */
  @Get("export")
  async export(@CurrentAuth() a: AuthCtx, @Res({ passthrough: true }) res: Response) {
    res.setHeader("Cache-Control", "no-store"); res.setHeader("Content-Disposition", 'attachment; filename="mixmatch-data.json"');
    const h = a.handle; const q = async (sql: string, p: unknown[]) => h ? (await this.pg.query(sql, p)).rows : [];
    return {
      schemaVersion: 1, exportedAt: new Date().toISOString(), account: { email: a.email }, profile: h ? await this.repo.own(h) : null,
      notificationPreferences: await q("SELECT category, enabled, email FROM notifications.preferences WHERE handle=$1", [h]),
      following: await q("SELECT followee, created_at FROM social.follows WHERE follower=$1", [h]),
      followers: await q("SELECT follower, created_at FROM social.follows WHERE followee=$1", [h]),
      circles: await q("SELECT circle, joined_at FROM circles.members WHERE handle=$1", [h]),
      posts: await q("SELECT id, circle, kind, title, artist, note AS text, link_url AS link, provider, created_at, edited_at, deleted_at FROM circles.drops WHERE by=$1 ORDER BY created_at", [h]),
      savedPosts: await q("SELECT drop_id, created_at FROM social.saved_drops WHERE handle=$1", [h]),
      blocks: await q("SELECT blocked, created_at FROM social.blocks WHERE blocker=$1", [h]),
      messagesSentByYou: await q("SELECT CASE WHEN c.user_a=$1 THEN c.user_b ELSE c.user_a END AS to_handle, m.body, m.created_at FROM messages.messages m JOIN messages.conversations c ON c.id=m.conversation_id WHERE m.sender=$1 AND m.removed_at IS NULL ORDER BY m.id", [h]),
      bookingRequests: await q("SELECT id, handle AS recipient, requester, event_date, budget, message, status, response_note, created_at FROM bookings.requests WHERE requester=$1 OR handle=$1", [h]),
      gigsPosted: await q("SELECT o.id, o.kind, o.title, o.city, o.fee_min, o.fee_max, o.status, (SELECT count(*)::int FROM opps.applications x WHERE x.opportunity_id=o.id) AS applications FROM opps.opportunities o WHERE o.by=$1", [h]),
      applications: await q("SELECT opportunity_id, note, ask, status, created_at FROM opps.applications WHERE applicant=$1", [h]),
      notifications: await q("SELECT category, title, body, link, created_at, read_at FROM notifications.items WHERE recipient=$1 ORDER BY created_at DESC", [h]),
      mixDrops: await q("SELECT week_start, personalised, items FROM mixdrop.editions WHERE handle=$1 ORDER BY week_start DESC", [h]),
      reportsFiled: await q("SELECT target_type, target_id, reason, status, created_at FROM moderation.reports WHERE reporter=$1", [h]),
      moderationDecisions: await q("SELECT d.action, d.reason, d.status, d.created_at, ap.statement AS appeal_statement, ap.status AS appeal_status FROM moderation.decisions d LEFT JOIN moderation.appeals ap ON ap.decision_id=d.id WHERE d.subject=$1", [h]),
      devices: await this.auth.listSessions(a.accountId, a.sessionId),
    };
  }

  /**
   * Deletion: needs a sign-in within 15 minutes and the typed handle/email; rate-limited. Removes the account, profile, Soundprint, posts, memberships, follows,
   * saves, blocks, bookings, gigs, applications, notifications (including ones about you), conversations (for BOTH participants), Mix Drops and sessions.
   * Retained: moderation reports about you (anonymised to "deleted-user", dismissed if open) and report snapshots, for up to 365 days; security audit events
   * without personal identifiers. Backups are not erased by this operation.
   */
  @Delete() @HttpCode(204)
  async remove(@CurrentAuth() a: AuthCtx, @Body() b: DeleteDto, @Res({ passthrough: true }) res: Response) {
    if (Date.now() - new Date(a.sessionCreatedAt).getTime() > 15 * 60_000) throw new ForbiddenException("recent_login_required");
    if (b.confirm !== (a.handle ?? a.email)) throw new BadRequestException("confirmation_mismatch");
    await this.rl.enforce(`delete:${a.accountId}`, 3, 86400);
    const c = await this.pg.connect();
    try {
      await c.query("BEGIN");
      if (a.handle) {
        await c.query("UPDATE moderation.reports SET status='dismissed', resolved_at=now(), resolution='subject deleted their account' WHERE target_type='user' AND target_id=$1 AND status='open'", [a.handle]);
        await c.query("UPDATE moderation.reports SET target_id='deleted-user' WHERE target_type='user' AND target_id=$1", [a.handle]);
      }
      await c.query("DELETE FROM auth.audit_events WHERE account_id=$1", [a.accountId]); // security log rows carry IP addresses: removed with the account
      await c.query("DELETE FROM identity.accounts WHERE id=$1", [a.accountId]); // cascades everything else, including sessions
      await c.query("COMMIT");
    } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
    await this.auth.audit(null, "account_deleted", "-", {});
    res.clearCookie(this.cfg.cookieName, { path: "/" });
  }
}
