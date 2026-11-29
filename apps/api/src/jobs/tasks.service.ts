import { Inject, Injectable, Logger } from "@nestjs/common";
import { Pool } from "pg";
import { PG } from "../db/db.module";
import { Notifier } from "../notifier.service";

type Handler = (payload: any) => Promise<void>;
export const MAX_TASK_ATTEMPTS = 6;

/** Durable, retryable background tasks stored in Postgres. Enqueueing is idempotent via dedupe_key. */
@Injectable()
export class Tasks {
  private log = new Logger("Tasks");
  private handlers: Record<string, Handler> = {};
  constructor(@Inject(PG) private pg: Pool, private notifier: Notifier) {
    this.handlers.circle_fanout = (p) => this.circleFanout(p.postId);
  }
  async enqueue(type: string, payload: object, dedupeKey: string, db: Pool | import("pg").PoolClient = this.pg) {
    await db.query("INSERT INTO jobs.tasks(type, payload, dedupe_key) VALUES($1,$2,$3) ON CONFLICT (dedupe_key) DO NOTHING", [type, JSON.stringify(payload), dedupeKey]);
  }
  async runDue(limit = 20): Promise<{ done: number; failed: number }> {
    let done = 0, failed = 0;
    const c = await this.pg.connect();
    try {
      await c.query("BEGIN");
      const due = (await c.query("SELECT id, type, payload, attempts FROM jobs.tasks WHERE done_at IS NULL AND run_at <= now() ORDER BY run_at, id LIMIT $1 FOR UPDATE SKIP LOCKED", [limit])).rows;
      for (const t of due) {
        try { const h = this.handlers[t.type]; if (!h) throw new Error("unknown_task_type"); await h(t.payload); await c.query("UPDATE jobs.tasks SET done_at = now(), attempts = attempts + 1, last_error = NULL WHERE id = $1", [t.id]); done++; }
        catch (e) {
          failed++; const attempts = t.attempts + 1; const giveUp = attempts >= MAX_TASK_ATTEMPTS;
          await c.query("UPDATE jobs.tasks SET attempts = $2::int, last_error = $3::text, run_at = now() + (power(2, $2::int) || ' minutes')::interval, done_at = CASE WHEN $4::boolean THEN now() ELSE NULL END WHERE id = $1", [t.id, attempts, (giveUp ? "gave up: " : "") + String((e as Error).message).slice(0, 150), giveUp]);
        }
      }
      await c.query("COMMIT");
    } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
    return { done, failed };
  }

  /** At most one "new in Circle" notification per member per Circle per day, capped at 200 recipients per post. */
  private async circleFanout(postId: string) {
    const p = (await this.pg.query(
      `SELECT d.id, d.by, d.title, d.circle, d.created_at, c.name AS circle_name, u.name AS author FROM circles.drops d JOIN circles.circles c ON c.slug = d.circle JOIN identity.users u ON u.handle = d.by
       WHERE d.id = $1 AND d.deleted_at IS NULL AND u.status = 'active'`, [postId])).rows[0];
    if (!p) return;
    const members = (await this.pg.query(
      `SELECT m.handle FROM circles.members m JOIN identity.users u ON u.handle = m.handle WHERE m.circle = $1 AND m.handle <> $2 AND u.status = 'active' AND u.kind = 'real' ORDER BY m.joined_at LIMIT 200`, [p.circle, p.by])).rows;
    const day = new Date(p.created_at).toISOString().slice(0, 10);
    for (const m of members) await this.notifier.notify({ recipient: m.handle, actor: p.by, category: "circles", type: "circle_post", title: `New in ${p.circle_name}`, body: `${p.author} shared${p.title ? ` “${p.title}”` : " a post"}`, link: `/circles/${p.circle}`, resourceType: "post", resourceId: p.id, dedupeKey: `circle:${p.circle}:${day}` });
  }
}
