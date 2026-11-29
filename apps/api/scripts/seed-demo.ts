// FICTIONAL demo people, drops and gigs for development and design review. Refuses to run in production.
import { Pool } from "pg";
import { circles, drops, opportunities, people } from "@mixmatch/contracts";

if (process.env.NODE_ENV === "production") { console.error("Refusing to seed demo data in production."); process.exit(1); }
const url = process.env.DATABASE_URL ?? "postgres://mixmatch:mixmatch_dev@localhost:5439/mixmatch";
(async () => {
  const pool = new Pool({ connectionString: url });
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("DELETE FROM circles.drops WHERE by IN (SELECT handle FROM identity.users WHERE kind='demo')");
    await c.query("DELETE FROM identity.users WHERE kind='demo'"); // cascades prints, memberships, follows, gigs, bookings
    for (const p of people) {
      await c.query("INSERT INTO identity.users(handle,name,city,roles,bio,available,rate_from,rate_to,rate_unit,seed,joined,tracks,kind) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'demo')",
        [p.handle, p.name, p.city, p.roles, p.bio, p.available ?? null, p.rate?.from ?? null, p.rate?.to ?? null, p.rate?.unit ?? null, p.seed, p.since, JSON.stringify(p.tracks ?? [])]);
      await c.query("INSERT INTO soundprint.prints(handle,artists,moods,scenes,anthem_title,anthem_artist,obsession) VALUES($1,$2,$3,$4,$5,$6,$7)", [p.handle, p.artists, p.moods, p.scenes, p.anthem.title, p.anthem.artist, p.obsession]);
      for (const s of p.circles) await c.query("INSERT INTO circles.members(circle,handle) VALUES($1,$2)", [s, p.handle]);
    }
    for (const x of circles) await c.query("UPDATE circles.circles SET lead=$2, next_event=$3, demo_members=$4 WHERE slug=$1", [x.slug, x.lead, x.next ? JSON.stringify(x.next) : null, x.members]);
    for (const d of drops) await c.query("INSERT INTO circles.drops(id,circle,by,title,artist,note,demo_saves,ago) VALUES($1,$2,$3,$4,$5,$6,$7,$8)", [d.id, d.circle, d.by, d.title, d.artist, d.note, d.saves, d.ago]);
    // Demo gigs get real dates relative to today (re-seeding refreshes them), so they expire like member gigs. "Rolling" stays undated.
    const inDays: Record<string, number> = { o1: 12, o3: 20, o4: 27 };
    for (const o of opportunities) await c.query("INSERT INTO opps.opportunities(id,kind,title,city,date,event_date,fee_min,fee_max,by,wants,demo_applicants,blurb) VALUES($1,$2,$3,$4,$5,current_date + $12::int,$6,$7,$8,$9,$10,$11) ON CONFLICT (id) DO UPDATE SET event_date = EXCLUDED.event_date", [o.id, o.kind, o.title, o.city, o.date, o.feeMin, o.feeMax, o.by, o.wants, o.applicants, o.blurb, inDays[o.id] ?? null]);
    await c.query("COMMIT");
    console.log("demo data seeded:", people.length, "people,", drops.length, "drops,", opportunities.length, "gigs (all fictional)");
  } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); await pool.end(); }
})().catch((e) => { console.error(e); process.exit(1); });
