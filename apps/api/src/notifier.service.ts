import { Inject, Injectable } from "@nestjs/common";
import { Pool, PoolClient } from "pg";
import { CONFIG, Config } from "./config";
import { PG } from "./db/db.module";

export const CATEGORIES = ["social", "bookings", "gigs", "circles", "messages", "moderation", "mixdrop"] as const;
export type Category = (typeof CATEGORIES)[number];
export interface NotifyInput { recipient: string; actor?: string | null; category: Category; type: string; title: string; body?: string; link: string; resourceType?: string; resourceId?: string; dedupeKey: string; refresh?: boolean }
type Db = Pool | PoolClient;

/**
 * Single entry point for in-app notifications (and, when enabled, queued email).
 * Rules: never notify yourself; respect per-category preferences (moderation cannot be switched off); skip suspended recipients and blocked pairs;
 * dedupe on (recipient, dedupe_key) so retries and repeated events cannot create duplicates.
 */
@Injectable()
export class Notifier {
  constructor(@Inject(PG) private pg: Pool, @Inject(CONFIG) private cfg: Config) {}

  async name(handle: string): Promise<string> { return (await this.pg.query("SELECT name FROM identity.users WHERE handle = $1", [handle])).rows[0]?.name ?? handle; }

  async notify(n: NotifyInput, db: Db = this.pg): Promise<"created" | "refreshed" | "duplicate" | "skipped"> {
    if (n.actor && n.actor === n.recipient) return "skipped";
    const r = (await db.query(
      `SELECT u.status, COALESCE(p.enabled, true) AS enabled, COALESCE(p.email, false) AS email,
         ($2::text IS NOT NULL AND EXISTS (SELECT 1 FROM social.blocks b WHERE (b.blocker = $1 AND b.blocked = $2) OR (b.blocker = $2 AND b.blocked = $1))) AS blocked
       FROM identity.users u LEFT JOIN notifications.preferences p ON p.handle = u.handle AND p.category = $3 WHERE u.handle = $1`, [n.recipient, n.actor ?? null, n.category])).rows[0];
    if (!r || r.blocked) return "skipped";
    const moderation = n.category === "moderation";
    if (!moderation && (r.status !== "active" || !r.enabled)) return "skipped";
    const conflict = n.refresh ? "DO UPDATE SET read_at = NULL, created_at = now(), title = EXCLUDED.title, body = EXCLUDED.body" : "DO NOTHING";
    const ins = await db.query(
      `INSERT INTO notifications.items(recipient, actor, category, type, title, body, link, resource_type, resource_id, dedupe_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (recipient, dedupe_key) ${conflict} RETURNING id, (xmax = 0) AS inserted`,
      [n.recipient, n.actor ?? null, n.category, n.type, n.title.slice(0, 140), (n.body ?? "").slice(0, 300), n.link, n.resourceType ?? null, n.resourceId ?? null, n.dedupeKey]);
    if (!ins.rowCount) return "duplicate";
    const { id, inserted } = ins.rows[0];
    if (inserted && this.cfg.emailNotifications && (moderation || r.email)) {
      await db.query(
        `INSERT INTO notifications.email_outbox(recipient, notification_id, subject, body) VALUES ($1,$2,$3,$4) ON CONFLICT (notification_id) DO NOTHING`,
        [n.recipient, id, n.title.slice(0, 140), `${n.body ?? ""}\n\n${this.cfg.webPublicUrl}${n.link}\n\nYou can change which emails you get in Settings: ${this.cfg.webPublicUrl}/settings`.trim()]);
    }
    return inserted ? "created" : "refreshed";
  }
}
