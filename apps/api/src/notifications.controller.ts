import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from "@nestjs/common";
import { IsBoolean } from "class-validator";
import { Pool } from "pg";
import { AuthCtx } from "./auth.service";
import { CurrentAuth, HandleGuard } from "./auth.guard";
import { PG } from "./db/db.module";
import { CATEGORIES } from "./notifier.service";

class PrefDto { @IsBoolean() enabled: boolean; @IsBoolean() email: boolean; }

/** Notifications are keyed by the session's handle; suspended users can still read them (they carry moderation decisions). */
@Controller("v1/me")
@UseGuards(HandleGuard)
export class NotificationsController {
  constructor(@Inject(PG) private pg: Pool) {}

  @Get("notifications")
  async list(@CurrentAuth() a: AuthCtx, @Query("cursor") cursor?: string, @Query("limit") limitRaw?: string, @Query("unread") unread?: string) {
    const limit = Math.min(Math.max(parseInt(limitRaw ?? "20", 10) || 20, 1), 50);
    const args: unknown[] = [a.handle, limit + 1]; let where = "recipient = $1";
    if (cursor) { const [t, id] = cursor.split("|"); if (!t || !/^[0-9a-f-]{36}$/.test(id ?? "") || Number.isNaN(Date.parse(t))) throw new BadRequestException("cursor_invalid"); args.push(t, id); where += ` AND (created_at, id) < ($3::timestamptz, $4::uuid)`; }
    if (unread === "true") where += " AND read_at IS NULL";
    const rows = (await this.pg.query(`SELECT id, category, type, title, body, link, created_at, read_at, actor FROM notifications.items WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT $2`, args)).rows;
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return { items: page.map((r: any) => ({ id: r.id, category: r.category, type: r.type, title: r.title, body: r.body, link: r.link, createdAt: r.created_at, read: !!r.read_at })), nextCursor: rows.length > limit && last ? `${new Date(last.created_at).toISOString()}|${last.id}` : null };
  }

  @Get("counts")
  async counts(@CurrentAuth() a: AuthCtx) {
    const n = (await this.pg.query("SELECT count(*)::int n FROM notifications.items WHERE recipient = $1 AND read_at IS NULL", [a.handle])).rows[0].n;
    const m = (await this.pg.query(
      `SELECT count(*)::int n FROM messages.messages ms JOIN messages.conversations c ON c.id = ms.conversation_id
       LEFT JOIN messages.reads r ON r.conversation_id = c.id AND r.handle = $1
       WHERE (c.user_a = $1 OR c.user_b = $1) AND ms.sender <> $1 AND ms.id > COALESCE(r.last_read_id, 0) AND ms.removed_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM social.blocks b WHERE (b.blocker = c.user_a AND b.blocked = c.user_b) OR (b.blocker = c.user_b AND b.blocked = c.user_a))`, [a.handle])).rows[0].n;
    return { notifications: n, messages: m };
  }

  @Post("notifications/read-all") @HttpCode(204)
  async readAll(@CurrentAuth() a: AuthCtx) { await this.pg.query("UPDATE notifications.items SET read_at = now() WHERE recipient = $1 AND read_at IS NULL", [a.handle]); }

  @Post("notifications/:id/read") @HttpCode(204)
  async read(@CurrentAuth() a: AuthCtx, @Param("id", ParseUUIDPipe) id: string) { await this.pg.query("UPDATE notifications.items SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND recipient = $2", [id, a.handle]); } // other people's ids are a silent no-op

  @Get("notification-preferences")
  async prefs(@CurrentAuth() a: AuthCtx) {
    const rows = (await this.pg.query("SELECT category, enabled, email FROM notifications.preferences WHERE handle = $1", [a.handle])).rows;
    return CATEGORIES.map((c) => { const r = rows.find((x: any) => x.category === c); return { category: c, enabled: c === "moderation" ? true : r?.enabled ?? true, email: c === "moderation" ? true : r?.email ?? false, locked: c === "moderation" }; });
  }
  @Put("notification-preferences/:category") @HttpCode(204)
  async setPref(@CurrentAuth() a: AuthCtx, @Param("category") category: string, @Body() b: PrefDto) {
    if (!(CATEGORIES as readonly string[]).includes(category) || category === "moderation") throw new BadRequestException("category_invalid");
    await this.pg.query("INSERT INTO notifications.preferences(handle, category, enabled, email) VALUES($1,$2,$3,$4) ON CONFLICT (handle, category) DO UPDATE SET enabled = $3, email = $4", [a.handle, category, b.enabled, b.enabled && b.email]);
  }
}
