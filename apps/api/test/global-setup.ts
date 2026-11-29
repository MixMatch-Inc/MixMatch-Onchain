import { execSync } from "child_process";
export const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgres://mixmatch:mixmatch_dev@localhost:5439/mixmatch_test";
export default async function () {
  const env = { ...process.env, DATABASE_URL: TEST_DB, NODE_ENV: "test" };
  for (const s of ["migrate", "seed:launch", "seed:demo"]) execSync(`pnpm run ${s}`, { env, stdio: "pipe", cwd: __dirname + "/.." });
}
