// Real launch content only: cities, the artist catalogue and the opening Circles. Idempotent and safe in production.
import { Pool } from "pg";
import { artists, circles, cities } from "@mixmatch/contracts";

const url = process.env.DATABASE_URL ?? (process.env.NODE_ENV === "production" ? "" : "postgres://mixmatch:mixmatch_dev@localhost:5439/mixmatch");
(async () => {
  if (!url) throw new Error("DATABASE_URL is required");
  const pool = new Pool({ connectionString: url });
  for (const c of cities) await pool.query("INSERT INTO geo.cities VALUES($1,$2,$3) ON CONFLICT (slug) DO UPDATE SET name=$2, blurb=$3", [c.slug, c.name, c.blurb]);
  for (const a of artists) await pool.query("INSERT INTO soundprint.artists VALUES($1,$2,$3,$4) ON CONFLICT (id) DO UPDATE SET name=$2, scenes=$3, popularity=$4", [a.id, a.name, a.scenes, a.popularity]);
  for (const x of circles) await pool.query(
    "INSERT INTO circles.circles(slug,name,city,sound,blurb,rules,seed,visibility) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (slug) DO UPDATE SET name=$2, city=$3, sound=$4, blurb=$5, rules=$6, seed=$7, visibility=$8",
    [x.slug, x.name, x.city, x.sound, x.blurb, x.rules, x.seed, x.visibility ?? "public"]);
  console.log("launch content ready:", cities.length, "cities,", artists.length, "artists,", circles.length, "circles");
  await pool.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
