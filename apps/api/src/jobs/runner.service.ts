import { Inject, Injectable, Logger } from "@nestjs/common";
import { Pool } from "pg";
import { PG } from "../db/db.module";
import { MixDrops } from "./mixdrop.service";
import { Outbox } from "./outbox.service";
import { Tasks } from "./tasks.service";

const LOCK_ID = 727001;

/**
 * One scheduler tick. Safe to run from several workers: a Postgres advisory lock lets only one run at a time, and every step is idempotent
 * (unique keys, ON CONFLICT, dedupe keys), so overlapping or repeated ticks never duplicate drops, notifications or emails.
 */
@Injectable()
export class JobRunner {
  private log = new Logger("Jobs");
  constructor(@Inject(PG) private pg: Pool, private tasks: Tasks, private mixdrops: MixDrops, private outbox: Outbox) {}

  async tick(now = new Date()) {
    const c = await this.pg.connect();
    try {
      if (!(await c.query("SELECT pg_try_advisory_lock($1) AS ok", [LOCK_ID])).rows[0].ok) return { skipped: "another worker holds the lock" };
      try {
        const tasks = await this.tasks.runDue();
        const gen = await this.mixdrops.generateDue(now);
        const delivery = await this.mixdrops.deliverPending();
        const email = await this.outbox.flush();
        const retention = await this.retention();
        return { tasks, mixdrop: { ...gen, ...delivery }, email, retention };
      } finally { await c.query("SELECT pg_advisory_unlock($1)", [LOCK_ID]); }
    } finally { c.release(); }
  }

  /** Retention policy (documented in docs/12-known-limitations.md and 09-production-deployment.md). */
  async retention() {
    const q = async (sql: string) => (await this.pg.query(sql)).rowCount ?? 0;
    return {
      notifications: await q("DELETE FROM notifications.items WHERE created_at < now() - interval '90 days'"),
      emailOutbox: await q("DELETE FROM notifications.email_outbox WHERE (sent_at IS NOT NULL AND sent_at < now() - interval '30 days') OR created_at < now() - interval '90 days'"),
      loginCodes: await q("DELETE FROM auth.login_codes WHERE created_at < now() - interval '1 day'"),
      emailChanges: await q("DELETE FROM auth.email_changes WHERE created_at < now() - interval '1 day'"),
      rateLimits: await q("DELETE FROM auth.rate_limits WHERE window_start < now() - interval '1 day'"),
      sessions: await q("DELETE FROM auth.sessions WHERE (revoked_at IS NOT NULL AND revoked_at < now() - interval '30 days') OR expires_at < now() - interval '30 days'"),
      tasks: await q("DELETE FROM jobs.tasks WHERE done_at IS NOT NULL AND done_at < now() - interval '14 days'"),
      auditEvents: await q("DELETE FROM auth.audit_events WHERE at < now() - interval '365 days'"),
      resolvedReports: await q("DELETE FROM moderation.reports WHERE status <> 'open' AND resolved_at < now() - interval '365 days'"),
    };
  }
}
