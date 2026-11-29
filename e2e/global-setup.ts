import { execSync } from "child_process";
import { Pool } from "pg";
const TEST_DB = "postgres://mixmatch:mixmatch_dev@localhost:5439/mixmatch_test";
export default async function () {
  const env = { ...process.env, DATABASE_URL: TEST_DB, NODE_ENV: "test" };
  for (const s of ["migrate", "seed:launch", "seed:demo"]) execSync(`pnpm --filter @mixmatch/api run ${s}`, { env, stdio: "pipe" });
  const pg = new Pool({ connectionString: TEST_DB });
  await pg.query("DELETE FROM circles.drops WHERE by IN (SELECT handle FROM identity.users WHERE kind='real'); DELETE FROM identity.accounts; DELETE FROM auth.login_codes; DELETE FROM auth.rate_limits; DELETE FROM auth.audit_events; DELETE FROM moderation.reports; DELETE FROM social.saved_drops; DELETE FROM social.follows; DELETE FROM social.blocks; DELETE FROM jobs.tasks; DELETE FROM mixdrop.editions; DELETE FROM moderation.decisions;");
  await pg.end();
  await fetch("http://localhost:8026/api/v1/messages", { method: "DELETE" }).catch(() => {});
}
