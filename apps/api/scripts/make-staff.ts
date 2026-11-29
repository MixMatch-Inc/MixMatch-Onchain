// Grant moderation access to an existing account: pnpm --filter @mixmatch/api make-staff you@example.com
import { Pool } from "pg";
(async () => {
  const email = process.argv[2]?.toLowerCase();
  const url = process.env.DATABASE_URL; if (!url) throw new Error("DATABASE_URL is required");
  if (!email) throw new Error("usage: make-staff <email>");
  const pool = new Pool({ connectionString: url });
  const r = await pool.query("UPDATE identity.accounts SET is_staff = true WHERE email = $1", [email]);
  if (r.rowCount) await pool.query("INSERT INTO auth.audit_events(account_id,type) SELECT id, 'staff_granted' FROM identity.accounts WHERE email = $1", [email]);
  console.log(r.rowCount ? `${email} is now staff` : "no such account (sign in once first)"); await pool.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
