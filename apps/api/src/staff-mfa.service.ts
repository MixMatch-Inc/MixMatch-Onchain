import { ConflictException, ForbiddenException, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import * as OTPAuth from "otpauth";
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "crypto";
import { Pool } from "pg";
import { CONFIG, Config } from "./config";
import { PG } from "./db/db.module";
import { RateLimit } from "./ratelimit.service";

/** Staff MFA: standard RFC 6238 TOTP (via the `otpauth` library), secrets encrypted at rest (AES-256-GCM, key derived from AUTH_SECRET), replay protection, single-use recovery codes. */
@Injectable()
export class StaffMfa {
  constructor(@Inject(PG) private pg: Pool, @Inject(CONFIG) private cfg: Config, private rl: RateLimit) {}
  private key() { return Buffer.from(hkdfSync("sha256", this.cfg.authSecret, "mixmatch-staff-totp", "v1", 32)); }
  private enc(plain: string) { const iv = randomBytes(12); const c = createCipheriv("aes-256-gcm", this.key(), iv); const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]); return Buffer.concat([iv, c.getAuthTag(), ct]); }
  private dec(buf: Buffer) { const d = createDecipheriv("aes-256-gcm", this.key(), buf.subarray(0, 12)); d.setAuthTag(buf.subarray(12, 28)); return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString("utf8"); }
  private totp(secretB32: string, label: string) { return new OTPAuth.TOTP({ issuer: "MixMatch", label, algorithm: "SHA1", digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(secretB32) }); }
  private rhash(code: string) { return createHmac("sha256", this.cfg.authSecret).update(`recovery:${code}`).digest(); }

  async status(accountId: string, sessionId: string) {
    const t = (await this.pg.query("SELECT confirmed_at FROM auth.staff_totp WHERE account_id = $1", [accountId])).rows[0];
    const s = (await this.pg.query("SELECT mfa_verified_at FROM auth.sessions WHERE id = $1", [sessionId])).rows[0];
    const fresh = !!s?.mfa_verified_at && Date.now() - new Date(s.mfa_verified_at).getTime() < this.cfg.staffMfaWindowMs;
    return { required: this.cfg.staffMfaRequired, enrolled: !!t?.confirmed_at, pendingEnrollment: !!t && !t.confirmed_at, verified: fresh };
  }

  async enroll(accountId: string, email: string) {
    const ex = (await this.pg.query("SELECT confirmed_at FROM auth.staff_totp WHERE account_id = $1", [accountId])).rows[0];
    if (ex?.confirmed_at) throw new ConflictException("already_enrolled"); // re-enrolment needs an operator (reset-staff-mfa), not self-service
    const secret = new OTPAuth.Secret({ size: 20 }).base32;
    await this.pg.query("INSERT INTO auth.staff_totp(account_id, secret_enc) VALUES($1,$2) ON CONFLICT (account_id) DO UPDATE SET secret_enc = $2, last_step = 0, created_at = now()", [accountId, this.enc(secret)]);
    return { secret, uri: this.totp(secret, email).toString() };
  }

  /** Confirms enrolment (first valid code, returns recovery codes once) or elevates the session. */
  async verify(accountId: string, sessionId: string, email: string, code: string) {
    await this.rl.enforce(`mfa:${accountId}`, 10, 900);
    const row = (await this.pg.query("SELECT secret_enc, confirmed_at, last_step FROM auth.staff_totp WHERE account_id = $1", [accountId])).rows[0];
    if (!row) throw new ForbiddenException("not_enrolled");
    if (!/^\d{6}$/.test(code)) throw new UnauthorizedException("invalid_code");
    const t = this.totp(this.dec(row.secret_enc), email);
    const delta = t.validate({ token: code, window: 1 });
    if (delta === null) throw new UnauthorizedException("invalid_code");
    const step = Math.floor(Date.now() / 30_000) + delta;
    if (step <= Number(row.last_step)) throw new UnauthorizedException("invalid_code"); // replay of an already-used code
    await this.pg.query("UPDATE auth.staff_totp SET last_step = $2, confirmed_at = COALESCE(confirmed_at, now()) WHERE account_id = $1", [accountId, step]);
    await this.pg.query("UPDATE auth.sessions SET mfa_verified_at = now() WHERE id = $1", [sessionId]);
    if (row.confirmed_at) return { ok: true };
    const codes = Array.from({ length: 8 }, () => randomBytes(4).toString("hex").replace(/(.{4})(.{4})/, "$1-$2"));
    for (const c of codes) await this.pg.query("INSERT INTO auth.recovery_codes(account_id, code_hash) VALUES($1,$2)", [accountId, this.rhash(c)]);
    return { ok: true, recoveryCodes: codes };
  }

  async recover(accountId: string, sessionId: string, code: string) {
    await this.rl.enforce(`mfa:${accountId}`, 10, 900);
    const h = this.rhash(code.trim().toLowerCase());
    const r = await this.pg.query("UPDATE auth.recovery_codes SET used_at = now() WHERE account_id = $1 AND code_hash = $2 AND used_at IS NULL RETURNING id", [accountId, h]);
    if (!r.rowCount) throw new UnauthorizedException("invalid_code");
    await this.pg.query("UPDATE auth.sessions SET mfa_verified_at = now() WHERE id = $1", [sessionId]);
    return { ok: true, remaining: (await this.pg.query("SELECT count(*)::int n FROM auth.recovery_codes WHERE account_id = $1 AND used_at IS NULL", [accountId])).rows[0].n };
  }
}
