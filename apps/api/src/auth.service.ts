import { HttpException, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "crypto";
import { Pool } from "pg";
import { CONFIG, Config } from "./config";
import { PG } from "./db/db.module";
import { Mailer } from "./mail";
import { RateLimit } from "./ratelimit.service";

export interface AuthCtx { accountId: string; email: string; isStaff: boolean; sessionId: string; sessionCreatedAt: Date; handle: string | null; profileActive: boolean; mfaVerifiedAt: Date | null }
export const TERMS_VERSION = "2026-10";
const sha256 = (s: string) => createHash("sha256").update(s).digest();
const FAIL = () => new UnauthorizedException("invalid_or_expired_code");

@Injectable()
export class AuthService {
  constructor(@Inject(PG) private pg: Pool, @Inject(CONFIG) private cfg: Config, private mail: Mailer, private rl: RateLimit) {}

  private codeHash(email: string, code: string) { return createHmac("sha256", this.cfg.authSecret).update(`${email}:${code}`).digest(); }
  async audit(accountId: string | null, type: string, ip: string, meta: object = {}) { await this.pg.query("INSERT INTO auth.audit_events(account_id,type,ip,meta) VALUES($1,$2,$3,$4)", [accountId, type, ip, JSON.stringify(meta)]); }

  /** Always resolves the same way whether or not the address has an account (no enumeration). */
  async requestCode(rawEmail: string, consent: boolean, ip: string) {
    const email = rawEmail.trim().toLowerCase();
    if (!consent) throw new HttpException("consent_required", 422);
    await this.rl.enforce(`code:ip:${ip}`, 20, 3600);
    // Throttles apply to every address equally, so a 429 reveals nothing about whether an account exists.
    const last = await this.pg.query("SELECT 1 FROM auth.login_codes WHERE email=$1 AND consumed_at IS NULL AND created_at > now() - interval '30 seconds'", [email]);
    if (last.rowCount) throw new HttpException("rate_limited", 429);
    await this.rl.enforce(`code:email:${email}`, 8, 3600);
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    await this.pg.query("UPDATE auth.login_codes SET consumed_at = now() WHERE email=$1 AND consumed_at IS NULL", [email]);
    await this.pg.query("INSERT INTO auth.login_codes(email, code_hash, consent, expires_at, ip) VALUES($1,$2,$3, now() + ($4 || ' milliseconds')::interval, $5)", [email, this.codeHash(email, code), consent, String(this.cfg.codeTtlMs), ip]);
    await this.mail.send(email, "Your MixMatch sign-in code", `Your MixMatch code is ${code}\n\nIt expires in 10 minutes and works once. If you didn't ask for it, you can ignore this email.`)
      .catch(() => this.audit(null, "email_send_failed", ip, { kind: "login_code" })); // observable, no address or code recorded; the user can request another code
  }

  async verify(rawEmail: string, code: string, ip: string, userAgent: string) {
    const email = rawEmail.trim().toLowerCase();
    await this.rl.enforce(`verify:ip:${ip}`, 30, 900);
    await this.rl.enforce(`verify:email:${email}`, 10, 900);
    await this.rl.enforce(`verify:email:day:${email}`, 25, 86400); // caps patient guessing across many codes: ~25 guesses/day against a 1-in-1,000,000 code
    const q = await this.pg.query("SELECT id, code_hash, consent, attempts FROM auth.login_codes WHERE email=$1 AND consumed_at IS NULL AND expires_at > now() ORDER BY created_at DESC LIMIT 1", [email]);
    const row = q.rows[0];
    if (!row) throw FAIL();
    const bumped = await this.pg.query("UPDATE auth.login_codes SET attempts = attempts + 1 WHERE id=$1 AND consumed_at IS NULL RETURNING attempts", [row.id]);
    if (!bumped.rowCount || bumped.rows[0].attempts > 5) throw FAIL();
    const ok = /^\d{6}$/.test(code) && timingSafeEqual(this.codeHash(email, code), row.code_hash);
    if (!ok) {
      if (bumped.rows[0].attempts >= 5) await this.pg.query("UPDATE auth.login_codes SET consumed_at = now() WHERE id=$1", [row.id]);
      throw FAIL();
    }
    const used = await this.pg.query("UPDATE auth.login_codes SET consumed_at = now() WHERE id=$1 AND consumed_at IS NULL RETURNING id", [row.id]); // single use, race-safe
    if (!used.rowCount) throw FAIL();

    let acct = (await this.pg.query("SELECT id, is_staff, disabled_at FROM identity.accounts WHERE email=$1", [email])).rows[0];
    let isNew = false;
    if (!acct) {
      if (!row.consent) throw FAIL();
      acct = (await this.pg.query("INSERT INTO identity.accounts(email, age_confirmed_at, terms_version) VALUES($1, now(), $2) RETURNING id, is_staff, disabled_at", [email, TERMS_VERSION])).rows[0];
      isNew = true;
    }
    if (acct.disabled_at) throw FAIL();
    const token = randomBytes(32).toString("base64url");
    await this.pg.query("INSERT INTO auth.sessions(account_id, token_hash, expires_at, ip, user_agent) VALUES($1,$2, now() + ($3 || ' milliseconds')::interval, $4, $5)", [acct.id, sha256(token), String(this.cfg.sessionAbsoluteMs), ip, userAgent.slice(0, 200)]);
    await this.audit(acct.id, isNew ? "account_created" : "login", ip);
    return { token, isNew };
  }

  async resolve(token: string | undefined): Promise<AuthCtx | null> {
    if (!token || token.length > 100) return null;
    const r = await this.pg.query(
      `SELECT s.id sid, s.created_at screated, s.last_seen_at, a.id aid, a.email, a.is_staff, s.mfa_verified_at, u.handle, (u.status = 'active') AS active
       FROM auth.sessions s JOIN identity.accounts a ON a.id = s.account_id LEFT JOIN identity.users u ON u.account_id = a.id
       WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now() AND s.last_seen_at > now() - ($2 || ' milliseconds')::interval AND a.disabled_at IS NULL`,
      [sha256(token), String(this.cfg.sessionIdleMs)]);
    const x = r.rows[0];
    if (!x) return null;
    if (Date.now() - new Date(x.last_seen_at).getTime() > 5 * 60_000) this.pg.query("UPDATE auth.sessions SET last_seen_at = now() WHERE id=$1", [x.sid]).catch(() => {});
    return { accountId: x.aid, email: x.email, isStaff: x.is_staff, sessionId: x.sid, sessionCreatedAt: x.screated, handle: x.handle ?? null, profileActive: x.active ?? true, mfaVerifiedAt: x.mfa_verified_at ?? null };
  }
  async logout(sessionId: string) { await this.pg.query("UPDATE auth.sessions SET revoked_at = now() WHERE id=$1", [sessionId]); }
  async listSessions(accountId: string, current: string) {
    const r = await this.pg.query("SELECT id, created_at, last_seen_at, ip, user_agent FROM auth.sessions WHERE account_id=$1 AND revoked_at IS NULL AND expires_at > now() ORDER BY last_seen_at DESC", [accountId]);
    return r.rows.map((s: any) => ({ id: s.id, createdAt: s.created_at, lastSeenAt: s.last_seen_at, userAgent: s.user_agent, current: s.id === current }));
  }
  async revoke(accountId: string, id: string) { const r = await this.pg.query("UPDATE auth.sessions SET revoked_at = now() WHERE id=$1 AND account_id=$2 AND revoked_at IS NULL", [id, accountId]); return (r.rowCount ?? 0) > 0; }
  async revokeOthers(accountId: string, keep: string) { await this.pg.query("UPDATE auth.sessions SET revoked_at = now() WHERE account_id=$1 AND id <> $2 AND revoked_at IS NULL", [accountId, keep]); }
}
