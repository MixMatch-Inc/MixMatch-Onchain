// pnpm --filter @mixmatch/api revoke-staff you@example.com [--reset-mfa]
import { Pool } from "pg";
import { poolSsl } from "../src/db/ssl";
(async () => {
  const email = process.argv[2]?.toLowerCase(); const reset = process.argv.includes("--reset-mfa");
  const url = process.env.DATABASE_URL; if (!url) throw new Error("DATABASE_URL is required"); if (!email) throw new Error("usage: revoke-staff <email> [--reset-mfa]");
  const pool = new Pool({ connectionString: url, ssl: poolSsl(process.env.DATABASE_SSL ?? "disable", process.env.DATABASE_CA) });
  const a = (await pool.query("SELECT id FROM identity.accounts WHERE email=$1", [email])).rows[0];
  if (!a) { console.log("no such account"); await pool.end(); return; }
  if (reset) { await pool.query("DELETE FROM auth.staff_totp WHERE account_id=$1", [a.id]); await pool.query("DELETE FROM auth.recovery_codes WHERE account_id=$1", [a.id]); await pool.query("UPDATE auth.sessions SET mfa_verified_at=NULL WHERE account_id=$1", [a.id]); console.log("MFA enrolment cleared; the staff member must enrol again"); }
  else { await pool.query("UPDATE identity.accounts SET is_staff=false WHERE id=$1", [a.id]); await pool.query("INSERT INTO auth.audit_events(account_id,type) VALUES($1,'staff_revoked')", [a.id]); console.log("staff access revoked"); }
  await pool.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
