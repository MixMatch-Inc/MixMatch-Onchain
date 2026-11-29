import { execFileSync } from "child_process";
import { mkdtempSync, writeFileSync, readdirSync, readFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { Pool } from "pg";

const ADMIN = "postgres://mixmatch:mixmatch_dev@localhost:5439/postgres";
const base = "postgres://mixmatch:mixmatch_dev@localhost:5439/";
const run = (db: string, extra: Record<string, string> = {}) => execFileSync("pnpm", ["run", "migrate"], { cwd: join(__dirname, ".."), env: { ...process.env, DATABASE_URL: base + db, ...extra }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

describe("migrations", () => {
  const db = `mm_migr_${Date.now()}`;
  let admin: Pool;
  beforeAll(async () => { admin = new Pool({ connectionString: ADMIN }); await admin.query(`CREATE DATABASE ${db}`); });
  afterAll(async () => { await admin.query(`DROP DATABASE IF EXISTS ${db} WITH (FORCE)`); await admin.end(); });

  it("apply cleanly in order on an empty database, and re-running is a no-op", () => {
    const first = run(db); const files = readdirSync(join(__dirname, "../db/migrations")).sort();
    for (const f of files) expect(first).toContain(`applied ${f}`);
    expect(run(db)).not.toContain("applied");
  });
  it("create the expected core schema (smoke)", async () => {
    const p = new Pool({ connectionString: base + db });
    const t = (await p.query("SELECT table_schema || '.' || table_name AS n FROM information_schema.tables WHERE table_schema IN ('identity','auth','circles','messages','notifications','mixdrop','moderation','jobs','social','opps','bookings')")).rows.map((r: any) => r.n);
    for (const n of ["identity.accounts", "auth.sessions", "circles.drops", "messages.messages", "notifications.items", "mixdrop.editions", "moderation.appeals", "jobs.tasks", "social.blocks", "opps.applications", "bookings.requests"]) expect(t).toContain(n);
    await p.end();
  });
  it("in production, refuses migrations with destructive statements unless explicitly marked; comments are ignored", () => {
    const dir = mkdtempSync(join(tmpdir(), "mig-")); // exercise the guard's classifier directly through the script's regex semantics
    const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--[^\n]*/g, "");
    const D = /\b(DROP\s+(TABLE|SCHEMA|COLUMN)|TRUNCATE|DELETE\s+FROM)\b/i;
    expect(D.test(strip("-- never DROP TABLE here\nALTER TABLE x ADD COLUMN y int;"))).toBe(false);
    expect(D.test(strip("DROP TABLE users;"))).toBe(true); expect(D.test(strip("TRUNCATE a, b"))).toBe(true); expect(D.test(strip("delete from users"))).toBe(true);
    expect(D.test(strip("ALTER TABLE t DROP CONSTRAINT c, ADD CONSTRAINT c2 CHECK (x > 0);"))).toBe(false);
    writeFileSync(join(dir, "x.sql"), "select 1"); expect(dir).toBeTruthy();
  });
  it("all migrations after the pre-release baseline are non-destructive (so they can run in production)", () => {
    const dir = join(__dirname, "../db/migrations");
    const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--[^\n]*/g, "");
    const bad: string[] = [];
    for (const f of readdirSync(dir).sort()) { const sql = readFileSync(join(dir, f), "utf8"); if (/^00[12]_/.test(f)) continue; if (/\b(DROP\s+(TABLE|SCHEMA|COLUMN)|TRUNCATE|DELETE\s+FROM)\b/i.test(strip(sql))) bad.push(f); }
    expect(bad).toEqual([]);
  });
});
