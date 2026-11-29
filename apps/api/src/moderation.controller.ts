import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Query, UseGuards } from "@nestjs/common";
import { IsIn, IsOptional, IsString, Length, MaxLength } from "class-validator";
import { Pool } from "pg";
import { AuthCtx, AuthService } from "./auth.service";
import { CurrentAuth, HandleGuard, ProfileGuard, StaffBaseGuard, StaffGuard } from "./auth.guard";
import { PG } from "./db/db.module";
import { Outbox } from "./jobs/outbox.service";
import { Notifier } from "./notifier.service";
import { RateLimit } from "./ratelimit.service";
import { Repo } from "./repo";
import { StaffMfa } from "./staff-mfa.service";
import { isPgUnique } from "./validators";

class ReportDto {
  @IsIn(["user", "gig", "booking", "post", "message"]) targetType: "user" | "gig" | "booking" | "post" | "message";
  @IsString() @Length(1, 64) targetId: string;
  @IsIn(["spam", "harassment", "impersonation", "scam", "inappropriate", "other"]) reason: string;
  @IsOptional() @IsString() @MaxLength(500) details?: string;
}
class ResolveDto { @IsIn(["dismiss", "suspend_user", "reinstate_user", "close_gig", "remove_post", "remove_message"]) action: string; @IsString() @Length(5, 300) reason: string; }
class AppealDto { @IsString() @Length(10, 1000) statement: string; }
class AppealResolveDto { @IsIn(["uphold", "overturn"]) outcome: "uphold" | "overturn"; @IsString() @Length(5, 300) note: string; }
class CodeDto { @IsString() @Length(6, 12) code: string; }
const HIGH = new Set(["scam", "harassment", "impersonation"]);
const APPEAL_WINDOW_DAYS = 30;

@Controller("v1")
export class ModerationController {
  constructor(@Inject(PG) private pg: Pool, private rl: RateLimit, private auth: AuthService, private repo: Repo, private notifier: Notifier) {}

  // ---------------------------------------------------------------- reporting (any member)
  /** Users can only report what they can legitimately see or are party to. A snapshot is stored so staff can review without reading private context. */
  @Post("reports") @HttpCode(201) @UseGuards(ProfileGuard)
  async report(@CurrentAuth() a: AuthCtx, @Body() b: ReportDto) {
    await this.rl.enforce(`report:${a.accountId}`, 20, 86400);
    let snapshot = "";
    if (b.targetType === "user") {
      if (b.targetId === a.handle) throw new BadRequestException("cannot_report_self");
      const u = (await this.pg.query("SELECT name, bio FROM identity.users WHERE handle=$1", [b.targetId])).rows[0];
      if (!u) throw new NotFoundException(); snapshot = `${u.name} — ${u.bio}`;
    } else if (b.targetType === "gig") {
      const g = (await this.pg.query("SELECT title, blurb, by FROM opps.opportunities WHERE id=$1", [b.targetId])).rows[0];
      if (!g) throw new NotFoundException(); if (g.by === a.handle) throw new BadRequestException("cannot_report_self"); snapshot = `${g.title} — ${g.blurb}`;
    } else if (b.targetType === "booking") {
      const r = (await this.pg.query("SELECT message FROM bookings.requests WHERE id::text=$1 AND (requester=$2 OR handle=$2)", [b.targetId, a.handle])).rows[0];
      if (!r) throw new NotFoundException(); snapshot = r.message;
    } else if (b.targetType === "post") {
      const p = (await this.repo.posts({ id: b.targetId, viewer: a.handle, limit: 1 })).items[0]; // must be visible to the reporter (respects private Circles)
      if (!p) throw new NotFoundException(); if (p.by === a.handle) throw new BadRequestException("cannot_report_self");
      snapshot = `${p.title} ${p.artist}: ${p.note} ${p.url ?? ""}`;
    } else {
      const m = (await this.pg.query(
        `SELECT ms.body, ms.sender FROM messages.messages ms JOIN messages.conversations c ON c.id = ms.conversation_id WHERE ms.id::text = $1 AND ms.removed_at IS NULL AND (c.user_a = $2 OR c.user_b = $2)`, [b.targetId, a.handle])).rows[0];
      if (!m) throw new NotFoundException(); if (m.sender === a.handle) throw new BadRequestException("cannot_report_self");
      snapshot = `@${m.sender}: ${m.body}`; // only the reported message is retained for staff, not the conversation
    }
    try {
      await this.pg.query("INSERT INTO moderation.reports(reporter,target_type,target_id,reason,details,snapshot,priority) VALUES($1,$2,$3,$4,$5,$6,$7)", [a.handle, b.targetType, b.targetId, b.reason, b.details?.trim() ?? "", snapshot.slice(0, 1000), HIGH.has(b.reason) ? "high" : "normal"]);
    } catch (e) { if (isPgUnique(e)) throw new ConflictException("already_reported"); throw e; }
    await this.pg.query("UPDATE moderation.reports SET priority = 'high' WHERE target_type = $1 AND target_id = $2 AND status = 'open' AND (SELECT count(*) FROM moderation.reports WHERE target_type = $1 AND target_id = $2 AND status = 'open') >= 3", [b.targetType, b.targetId]);
    return { ok: true };
  }

  // ---------------------------------------------------------------- staff MFA
  @Get("staff/mfa") @UseGuards(StaffBaseGuard) mfaStatus(@CurrentAuth() a: AuthCtx) { return this.mfa.status(a.accountId, a.sessionId); }
  @Post("staff/mfa/enroll") @UseGuards(StaffBaseGuard) @HttpCode(200) mfaEnroll(@CurrentAuth() a: AuthCtx) { return this.mfa.enroll(a.accountId, a.email); }
  @Post("staff/mfa/verify") @UseGuards(StaffBaseGuard) @HttpCode(200) mfaVerify(@CurrentAuth() a: AuthCtx, @Body() b: CodeDto) { return this.mfa.verify(a.accountId, a.sessionId, a.email, b.code); }
  @Post("staff/mfa/recover") @UseGuards(StaffBaseGuard) @HttpCode(200) mfaRecover(@CurrentAuth() a: AuthCtx, @Body() b: CodeDto) { return this.mfa.recover(a.accountId, a.sessionId, b.code); }
  @Inject(StaffMfa) private mfa: StaffMfa;
  @Inject(Outbox) private outbox: Outbox;

  // ---------------------------------------------------------------- staff queue
  @Get("admin/reports") @UseGuards(StaffGuard)
  async queue(@Query("status") status = "open", @Query("type") type?: string, @Query("reason") reason?: string, @Query("priority") priority?: string) {
    if (!["open", "actioned", "dismissed"].includes(status)) throw new BadRequestException("status_invalid");
    const args: unknown[] = [status]; let w = "r.status = $1";
    if (type) { if (!["user", "gig", "booking", "post", "message"].includes(type)) throw new BadRequestException("type_invalid"); args.push(type); w += ` AND r.target_type = $${args.length}`; }
    if (reason) { args.push(reason); w += ` AND r.reason = $${args.length}`; }
    if (priority) { if (!["normal", "high"].includes(priority)) throw new BadRequestException("priority_invalid"); args.push(priority); w += ` AND r.priority = $${args.length}`; }
    return (await this.pg.query(
      `SELECT r.id, r.target_type, r.target_id, r.reason, r.details, r.snapshot, r.priority, r.status, r.created_at, r.resolution, r.reporter,
         (SELECT count(*)::int FROM moderation.reports x WHERE x.target_type = r.target_type AND x.target_id = r.target_id AND x.status = 'open') AS open_reports,
         CASE r.target_type WHEN 'user' THEN (SELECT json_build_object('handle',u.handle,'name',u.name,'status',u.status) FROM identity.users u WHERE u.handle=r.target_id)
                            WHEN 'gig' THEN (SELECT json_build_object('title',o.title,'by',o.by,'status',o.status) FROM opps.opportunities o WHERE o.id=r.target_id)
                            WHEN 'booking' THEN (SELECT json_build_object('requester',b.requester,'recipient',b.handle,'status',b.status) FROM bookings.requests b WHERE b.id::text=r.target_id)
                            WHEN 'post' THEN (SELECT json_build_object('title',d.title,'by',d.by,'deleted',d.deleted_at IS NOT NULL) FROM circles.drops d WHERE d.id=r.target_id)
                            ELSE (SELECT json_build_object('sender',m.sender,'removed',m.removed_at IS NOT NULL) FROM messages.messages m WHERE m.id::text=r.target_id) END AS target
       FROM moderation.reports r WHERE ${w} ORDER BY (r.priority = 'high') DESC, r.created_at LIMIT 200`, args)).rows;
  }

  private async subjectOf(type: string, id: string): Promise<string | null> {
    const q = type === "user" ? ["SELECT $1::text AS h", [id]] : type === "gig" ? ["SELECT by AS h FROM opps.opportunities WHERE id=$1", [id]] : type === "booking" ? ["SELECT requester AS h FROM bookings.requests WHERE id::text=$1", [id]] : type === "post" ? ["SELECT by AS h FROM circles.drops WHERE id=$1", [id]] : ["SELECT sender AS h FROM messages.messages WHERE id::text=$1", [id]];
    return (await this.pg.query(q[0] as string, q[1] as unknown[])).rows[0]?.h ?? null;
  }

  @Post("admin/reports/:id/resolve") @HttpCode(200) @UseGuards(StaffGuard)
  async resolve(@CurrentAuth() a: AuthCtx, @Param("id", ParseUUIDPipe) id: string, @Body() b: ResolveDto) {
    const rep = (await this.pg.query("SELECT id, target_type, target_id, reporter FROM moderation.reports WHERE id=$1 AND status='open'", [id])).rows[0];
    if (!rep) throw new NotFoundException();
    const subject = await this.subjectOf(rep.target_type, rep.target_id);
    if (subject) { const own = (await this.pg.query("SELECT 1 FROM identity.users WHERE handle=$1 AND account_id=$2", [subject, a.accountId])).rowCount; if (own) throw new ForbiddenException("conflict_of_interest"); }
    const need = (t: string) => { if (rep.target_type !== t) throw new BadRequestException(`not_a_${t}_report`); };
    let decisionAction: string | null = null;
    if (b.action === "suspend_user") {
      if (!subject) throw new NotFoundException();
      await this.pg.query("UPDATE identity.users SET status='suspended', updated_at=now() WHERE handle=$1 AND kind='real'", [subject]);
      await this.pg.query("UPDATE opps.opportunities SET status='closed' WHERE by=$1 AND status='open'", [subject]);
      decisionAction = "suspend_user";
    } else if (b.action === "reinstate_user") {
      if (!subject) throw new NotFoundException();
      await this.pg.query("UPDATE identity.users SET status='active', updated_at=now() WHERE handle=$1", [subject]);
      await this.pg.query("UPDATE moderation.decisions SET status='overturned' WHERE subject=$1 AND action='suspend_user' AND status='in_effect'", [subject]);
    } else if (b.action === "close_gig") { need("gig"); await this.pg.query("UPDATE opps.opportunities SET status='closed' WHERE id=$1", [rep.target_id]); decisionAction = "close_gig"; }
    else if (b.action === "remove_post") { need("post"); await this.pg.query("UPDATE circles.drops SET deleted_at=now() WHERE id=$1", [rep.target_id]); decisionAction = "remove_post"; }
    else if (b.action === "remove_message") { need("message"); await this.pg.query("UPDATE messages.messages SET removed_at=now() WHERE id::text=$1", [rep.target_id]); decisionAction = "remove_message"; }
    const status = b.action === "dismiss" ? "dismissed" : "actioned";
    // all open reports about the same target are closed with the same outcome
    await this.pg.query("UPDATE moderation.reports SET status=$4, resolved_by=$3, resolved_at=now(), resolution=$5 WHERE target_type=$1 AND target_id=$2 AND status='open'", [rep.target_type, rep.target_id, a.accountId, status, b.reason]);
    if (decisionAction && subject) {
      const d = (await this.pg.query("INSERT INTO moderation.decisions(report_id, subject, action, target_type, target_id, reason, staff) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id", [id, subject, decisionAction, rep.target_type, rep.target_id, b.reason, a.accountId])).rows[0];
      await this.notifier.notify({ recipient: subject, category: "moderation", type: "decision", title: DECISION_TITLE[decisionAction], body: `Reason: ${b.reason}. If you think this is a mistake you can appeal within ${APPEAL_WINDOW_DAYS} days.`, link: "/settings#appeals", resourceType: "decision", resourceId: d.id, dedupeKey: `decision:${d.id}` });
    } else if (b.action === "reinstate_user" && subject) {
      await this.notifier.notify({ recipient: subject, category: "moderation", type: "reinstated", title: "Your profile was reinstated", body: b.reason, link: "/settings", dedupeKey: `reinstated:${id}` });
    }
    if (rep.reporter) await this.notifier.notify({ recipient: rep.reporter, category: "moderation", type: "report_reviewed", title: "We reviewed your report", body: status === "dismissed" ? "We didn't find a violation of the rules this time." : "We took action. Thank you for helping keep MixMatch safe.", link: "/notifications", resourceType: "report", resourceId: id, dedupeKey: `report:${id}` });
    await this.auth.audit(a.accountId, "moderation_action", "-", { report: id, action: b.action }); // ids and action only: no content
    return { ok: true };
  }

  // ---------------------------------------------------------------- decisions and appeals (the affected member)
  @Get("me/decisions") @UseGuards(HandleGuard)
  async myDecisions(@CurrentAuth() a: AuthCtx) {
    const rows = (await this.pg.query(
      `SELECT d.id, d.action, d.reason, d.status, d.created_at, ap.status AS appeal_status, ap.resolution AS appeal_note, (d.created_at > now() - ($2 || ' days')::interval) AS in_window
       FROM moderation.decisions d LEFT JOIN moderation.appeals ap ON ap.decision_id = d.id WHERE d.subject = $1 ORDER BY d.created_at DESC LIMIT 50`, [a.handle, String(APPEAL_WINDOW_DAYS)])).rows;
    return rows.map((d: any) => ({ id: d.id, action: d.action, reason: d.reason, status: d.status, createdAt: d.created_at, appeal: d.appeal_status ? { status: d.appeal_status, note: d.appeal_note } : null, canAppeal: d.status === "in_effect" && !d.appeal_status && d.in_window }));
  }

  /** Only the subject of a decision may appeal it, once, while it is in effect and within the window. Suspended members can appeal (HandleGuard, not ProfileGuard). */
  @Post("decisions/:id/appeal") @HttpCode(201) @UseGuards(HandleGuard)
  async appeal(@CurrentAuth() a: AuthCtx, @Param("id", ParseUUIDPipe) id: string, @Body() b: AppealDto) {
    await this.rl.enforce(`appeal:${a.accountId}`, 5, 86400);
    const d = (await this.pg.query("SELECT status, created_at FROM moderation.decisions WHERE id=$1 AND subject=$2", [id, a.handle])).rows[0];
    if (!d) throw new NotFoundException();
    if (d.status !== "in_effect") throw new ConflictException("not_appealable");
    if (Date.now() - new Date(d.created_at).getTime() > APPEAL_WINDOW_DAYS * 86400_000) throw new ConflictException("appeal_window_closed");
    try { await this.pg.query("INSERT INTO moderation.appeals(decision_id, appellant, statement) VALUES($1,$2,$3)", [id, a.handle, b.statement.trim()]); }
    catch (e) { if (isPgUnique(e)) throw new ConflictException("already_appealed"); throw e; }
    return { ok: true };
  }

  @Get("admin/appeals") @UseGuards(StaffGuard)
  async appeals(@Query("status") status = "open") {
    if (!["open", "upheld", "overturned"].includes(status)) throw new BadRequestException("status_invalid");
    return (await this.pg.query(
      `SELECT ap.id, ap.statement, ap.status, ap.created_at, ap.resolution, d.action, d.reason AS decision_reason, d.target_type, d.target_id, d.subject
       FROM moderation.appeals ap JOIN moderation.decisions d ON d.id = ap.decision_id WHERE ap.status = $1 ORDER BY ap.created_at LIMIT 200`, [status])).rows;
  }

  @Post("admin/appeals/:id/resolve") @HttpCode(200) @UseGuards(StaffGuard)
  async resolveAppeal(@CurrentAuth() a: AuthCtx, @Param("id", ParseUUIDPipe) id: string, @Body() b: AppealResolveDto) {
    const ap = (await this.pg.query("SELECT ap.id, ap.appellant, d.id AS did, d.action, d.target_id, d.subject FROM moderation.appeals ap JOIN moderation.decisions d ON d.id = ap.decision_id WHERE ap.id=$1 AND ap.status='open'", [id])).rows[0];
    if (!ap) throw new NotFoundException();
    if ((await this.pg.query("SELECT 1 FROM identity.users WHERE handle=$1 AND account_id=$2", [ap.subject, a.accountId])).rowCount) throw new ForbiddenException("conflict_of_interest");
    const c = await this.pg.connect();
    try {
      await c.query("BEGIN");
      const upheld = b.outcome === "uphold";
      await c.query("UPDATE moderation.appeals SET status=$2, resolved_by=$3, resolved_at=now(), resolution=$4 WHERE id=$1", [id, upheld ? "upheld" : "overturned", a.accountId, b.note]);
      await c.query("UPDATE moderation.decisions SET status=$2 WHERE id=$1", [ap.did, upheld ? "upheld" : "overturned"]);
      if (!upheld) { // reverse the original action
        if (ap.action === "suspend_user" && !(await c.query("SELECT 1 FROM moderation.decisions WHERE subject=$1 AND action='suspend_user' AND status IN ('in_effect','upheld') AND id <> $2", [ap.subject, ap.did])).rowCount) await c.query("UPDATE identity.users SET status='active', updated_at=now() WHERE handle=$1", [ap.subject]);
        if (ap.action === "close_gig") await c.query("UPDATE opps.opportunities SET status='open' WHERE id=$1", [ap.target_id]);
        if (ap.action === "remove_post") await c.query("UPDATE circles.drops SET deleted_at=NULL WHERE id=$1", [ap.target_id]);
        if (ap.action === "remove_message") await c.query("UPDATE messages.messages SET removed_at=NULL WHERE id::text=$1", [ap.target_id]);
      }
      await c.query("COMMIT");
    } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
    if (ap.appellant) await this.notifier.notify({ recipient: ap.appellant, category: "moderation", type: "appeal_outcome", title: b.outcome === "overturn" ? "Your appeal succeeded" : "Your appeal was reviewed", body: b.note, link: "/settings#appeals", dedupeKey: `appeal:${id}` });
    await this.auth.audit(a.accountId, "appeal_resolved", "-", { appeal: id, outcome: b.outcome });
    return { ok: true };
  }

  /** Operational visibility for staff: mail and task backlogs. */
  @Get("admin/ops") @UseGuards(StaffGuard)
  async ops() {
    const tasks = (await this.pg.query("SELECT count(*) FILTER (WHERE done_at IS NULL)::int pending, count(*) FILTER (WHERE done_at IS NOT NULL AND last_error LIKE 'gave up%')::int gave_up FROM jobs.tasks")).rows[0];
    const editions = (await this.pg.query("SELECT count(*) FILTER (WHERE delivered_at IS NULL)::int undelivered FROM mixdrop.editions")).rows[0];
    return { email: await this.outbox.stats(), tasks, mixdrop: editions };
  }
}
const DECISION_TITLE: Record<string, string> = { suspend_user: "Your profile was suspended", close_gig: "One of your gigs was closed by moderators", remove_post: "One of your posts was removed by moderators", remove_message: "One of your messages was removed by moderators" };
