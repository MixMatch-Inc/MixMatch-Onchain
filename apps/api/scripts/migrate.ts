import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { Pool } from "pg";
import { poolSsl } from "../src/db/ssl";

const prod = process.env.NODE_ENV === "production";
const url = process.env.DATABASE_URL ?? (prod ? "" : "postgres://mixmatch:mixmatch_dev@localhost:5439/mixmatch");
if (!url) { console.error("DATABASE_URL is required"); process.exit(1); }
const DESTRUCTIVE = /\b(DROP\s+(TABLE|SCHEMA|COLUMN)|TRUNCATE|DELETE\s+FROM)\b/i;

(async () => {
  const pool = new Pool({ connectionString: url, ssl: poolSsl(process.env.DATABASE_SSL ?? "disable", process.env.DATABASE_CA) });
  await pool.query("CREATE TABLE IF NOT EXISTS public.schema_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())");
  const dir = join(__dirname, "../db/migrations");
  for (const f of readdirSync(dir).sort()) {
    if ((await pool.query("SELECT 1 FROM public.schema_migrations WHERE name=$1", [f])).rowCount) continue;
    const sql = readFileSync(join(dir, f), "utf8");
    // Safety: in production, destructive statements need an explicit "-- destructive-ok" marker in the file.
    const code = sql.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--[^\n]*/g, ""); // judge executable SQL only, not comments
    if (prod && DESTRUCTIVE.test(code) && !sql.includes("-- destructive-ok")) throw new Error(`Refusing to apply ${f} in production: contains destructive statements without a "-- destructive-ok" marker`);
    const c = await pool.connect();
    try { await c.query("BEGIN"); await c.query(sql); await c.query("INSERT INTO public.schema_migrations(name) VALUES($1)", [f]); await c.query("COMMIT"); console.log("applied", f); }
    catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
  }
  await pool.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
