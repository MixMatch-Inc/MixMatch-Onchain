import { Inject, Injectable, Logger } from "@nestjs/common";
import { Pool } from "pg";
import { PG } from "../db/db.module";
import { Mailer } from "../mail";

export const MAX_EMAIL_ATTEMPTS = 8;

/** Sends queued notification emails with exponential backoff. Failures are recorded (attempts, last_error) and retried; nothing is dropped silently. */
@Injectable()
export class Outbox {
  private log = new Logger("Outbox");
  constructor(@Inject(PG) private pg: Pool, private mail: Mailer) {}

  async flush(limit = 25): Promise<{ sent: number; failed: number }> {
    const c = await this.pg.connect(); let sent = 0, failed = 0;
    try {
      await c.query("BEGIN");
      const due = (await c.query(
        `SELECT o.id, o.subject, o.body, o.attempts, a.email FROM notifications.email_outbox o
         JOIN identity.users u ON u.handle = o.recipient JOIN identity.accounts a ON a.id = u.account_id
         WHERE o.sent_at IS NULL AND o.attempts < $2 AND o.next_attempt_at <= now() ORDER BY o.next_attempt_at LIMIT $1 FOR UPDATE OF o SKIP LOCKED`, [limit, MAX_EMAIL_ATTEMPTS])).rows;
      for (const m of due) {
        try { await this.mail.send(m.email, m.subject, m.body); await c.query("UPDATE notifications.email_outbox SET sent_at = now(), attempts = attempts + 1, last_error = NULL WHERE id = $1", [m.id]); sent++; }
        catch (e) {
          failed++;
          await c.query("UPDATE notifications.email_outbox SET attempts = attempts + 1, last_error = $2, next_attempt_at = now() + (LEAST(power(2, attempts + 1), 360) || ' minutes')::interval WHERE id = $1", [m.id, String((e as Error).message).slice(0, 120)]);
        }
      }
      await c.query("COMMIT");
    } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
    if (failed) this.log.warn(`${failed} email(s) failed and will be retried`);
    return { sent, failed };
  }
  async stats() {
    const r = (await this.pg.query(`SELECT count(*) FILTER (WHERE sent_at IS NULL AND attempts < $1)::int pending, count(*) FILTER (WHERE sent_at IS NULL AND attempts >= $1)::int gave_up, count(*) FILTER (WHERE sent_at IS NOT NULL)::int sent FROM notifications.email_outbox`, [MAX_EMAIL_ATTEMPTS])).rows[0];
    return r;
  }
}
