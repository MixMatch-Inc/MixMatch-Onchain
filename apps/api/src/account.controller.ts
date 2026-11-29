import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, HttpCode, Inject, Post, Req, UnauthorizedException, UseGuards } from "@nestjs/common";
import { IsEmail, IsString, Length, MaxLength } from "class-validator";
import { createHmac, randomInt, timingSafeEqual } from "crypto";
import type { Request } from "express";
import { Pool } from "pg";
import { AuthCtx, AuthService } from "./auth.service";
import { AuthGuard, CurrentAuth } from "./auth.guard";
import { CONFIG, Config } from "./config";
import { PG } from "./db/db.module";
import { Mailer } from "./mail";
import { RateLimit } from "./ratelimit.service";
import { clientIp } from "./security";
import { isPgUnique } from "./validators";

class RequestDto { @IsEmail() @MaxLength(254) newEmail: string; }
class ConfirmDto { @IsString() @Length(6, 6) code: string; }
const mask = (e: string) => e.replace(/^(.).*(@.*)$/, "$1***$2");

/** Email change: authenticated + recently signed in; the new address must prove control with an expiring single-use code; the account email only changes on confirmation. */
@Controller("v1/me/email")
@UseGuards(AuthGuard)
export class AccountController {
  constructor(@Inject(PG) private pg: Pool, @Inject(CONFIG) private cfg: Config, private rl: RateLimit, private mail: Mailer, private auth: AuthService) {}
  private hash(accountId: string, email: string, code: string) { return createHmac("sha256", this.cfg.authSecret).update(`emailchange:${accountId}:${email}:${code}`).digest(); }

  /** Always answers 202, whether or not the address is already taken (no enumeration through this route). */
  @Post("request") @HttpCode(202)
  async request(@CurrentAuth() a: AuthCtx, @Body() b: RequestDto, @Req() req: Request) {
    if (Date.now() - new Date(a.sessionCreatedAt).getTime() > 15 * 60_000) throw new ForbiddenException("recent_login_required");
    const next = b.newEmail.trim().toLowerCase();
    if (next === a.email) throw new BadRequestException("same_email");
    await this.rl.enforce(`emailchg:h:${a.accountId}`, 3, 3600); await this.rl.enforce(`emailchg:d:${a.accountId}`, 10, 86400);
    const taken = (await this.pg.query("SELECT 1 FROM identity.accounts WHERE email = $1", [next])).rowCount;
    await this.pg.query("UPDATE auth.email_changes SET consumed_at = now() WHERE account_id = $1 AND consumed_at IS NULL", [a.accountId]); // a new request supersedes any pending one
    if (taken) return { ok: true };
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    await this.pg.query("INSERT INTO auth.email_changes(account_id, new_email, code_hash, expires_at) VALUES($1,$2,$3, now() + interval '15 minutes')", [a.accountId, next, this.hash(a.accountId, next, code)]);
    const ip = clientIp(req);
    await this.mail.send(next, "Confirm your new MixMatch email", `Your code to confirm this email address is ${code}\n\nIt expires in 15 minutes and works once. If you didn't ask for this, ignore this email.`).catch(() => this.auth.audit(a.accountId, "email_send_failed", ip, { kind: "email_change_code" }));
    await this.mail.send(a.email, "A change of email was requested", `Someone signed in to your MixMatch account asked to change its email to ${mask(next)}. If this wasn't you, sign out of other devices in Settings and contact support.`).catch(() => {});
    await this.auth.audit(a.accountId, "email_change_requested", ip);
    return { ok: true };
  }

  @Post("confirm") @HttpCode(200)
  async confirm(@CurrentAuth() a: AuthCtx, @Body() b: ConfirmDto, @Req() req: Request) {
    await this.rl.enforce(`emailchg:v:${a.accountId}`, 10, 900); await this.rl.enforce(`emailchg:vd:${a.accountId}`, 25, 86400);
    const fail = () => new UnauthorizedException("invalid_or_expired_code");
    const row = (await this.pg.query("SELECT id, new_email, code_hash FROM auth.email_changes WHERE account_id = $1 AND consumed_at IS NULL AND expires_at > now() ORDER BY created_at DESC LIMIT 1", [a.accountId])).rows[0];
    if (!row) throw fail();
    const att = (await this.pg.query("UPDATE auth.email_changes SET attempts = attempts + 1 WHERE id = $1 AND consumed_at IS NULL RETURNING attempts", [row.id])).rows[0];
    if (!att || att.attempts > 5) throw fail();
    const ok = /^\d{6}$/.test(b.code) && timingSafeEqual(this.hash(a.accountId, row.new_email, b.code), row.code_hash);
    if (!ok) { if (att.attempts >= 5) await this.pg.query("UPDATE auth.email_changes SET consumed_at = now() WHERE id = $1", [row.id]); throw fail(); }
    const c = await this.pg.connect();
    try {
      await c.query("BEGIN");
      if (!(await c.query("UPDATE auth.email_changes SET consumed_at = now() WHERE id = $1 AND consumed_at IS NULL RETURNING id", [row.id])).rowCount) throw fail(); // single use, race-safe
      await c.query("UPDATE identity.accounts SET email = $2 WHERE id = $1", [a.accountId, row.new_email]); // unique index decides conflicts
      await c.query("UPDATE auth.sessions SET revoked_at = now() WHERE account_id = $1 AND id <> $2 AND revoked_at IS NULL", [a.accountId, a.sessionId]); // other devices must sign in again
      await c.query("COMMIT");
    } catch (e) { await c.query("ROLLBACK"); if (isPgUnique(e)) throw new ConflictException("email_unavailable"); throw e; } finally { c.release(); }
    await this.mail.send(a.email, "Your MixMatch email was changed", `The email on your MixMatch account was changed to ${mask(row.new_email)}. If this wasn't you, contact support immediately.`).catch(() => {});
    await this.auth.audit(a.accountId, "email_changed", clientIp(req));
    return { ok: true, email: row.new_email };
  }
}
