import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Query, UseGuards } from "@nestjs/common";
import { IsOptional, IsString, Length, Matches, MaxLength } from "class-validator";
import { Pool } from "pg";
import { AuthCtx } from "./auth.service";
import { CurrentAuth, ProfileGuard } from "./auth.guard";
import { PG } from "./db/db.module";
import { Notifier } from "./notifier.service";
import { RateLimit } from "./ratelimit.service";
import { Repo } from "./repo";

class StartDto { @IsString() @Matches(/^[a-z0-9._]{3,30}$/) handle: string; }
class SendDto { @IsString() @Length(1, 1000) body: string; @IsOptional() @IsString() @MaxLength(64) clientId?: string; }

const NOT_BLOCKED = (a: string, b: string) => `NOT EXISTS (SELECT 1 FROM social.blocks b WHERE (b.blocker = ${a} AND b.blocked = ${b}) OR (b.blocker = ${b} AND b.blocked = ${a}))`;
const shapeMsg = (r: any, me: string) => ({ id: String(r.id), mine: r.sender === me, body: r.removed_at ? "" : r.body, removed: !!r.removed_at, createdAt: r.created_at, clientId: r.client_id ?? undefined });

/**
 * Every operation verifies, in SQL, that the caller is one of the two participants and that neither has blocked the other.
 * Non-participants (and blocked pairs) get 404, so conversation ids reveal nothing. Plain text only; the UI renders bodies as text nodes.
 */
@Controller("v1/conversations")
@UseGuards(ProfileGuard)
export class MessagesController {
  constructor(@Inject(PG) private pg: Pool, private repo: Repo, private rl: RateLimit, private notifier: Notifier) {}

  private async mine(id: string, me: string) {
    const c = (await this.pg.query(
      `SELECT c.id, CASE WHEN c.user_a = $2 THEN c.user_b ELSE c.user_a END AS other FROM messages.conversations c
       WHERE c.id = $1 AND (c.user_a = $2 OR c.user_b = $2) AND ${NOT_BLOCKED("c.user_a", "c.user_b")}`, [id, me])).rows[0];
    if (!c) throw new NotFoundException();
    return c as { id: string; other: string };
  }

  @Get()
  async list(@CurrentAuth() a: AuthCtx) {
    const r = await this.pg.query(
      `SELECT c.id, o.handle, o.name, o.seed, lm.body, lm.sender, lm.created_at, lm.removed_at,
         (SELECT count(*)::int FROM messages.messages x WHERE x.conversation_id = c.id AND x.sender <> $1 AND x.id > COALESCE(r.last_read_id, 0) AND x.removed_at IS NULL) AS unread
       FROM messages.conversations c
       JOIN identity.users o ON o.handle = CASE WHEN c.user_a = $1 THEN c.user_b ELSE c.user_a END
       LEFT JOIN messages.reads r ON r.conversation_id = c.id AND r.handle = $1
       LEFT JOIN LATERAL (SELECT body, sender, created_at, removed_at FROM messages.messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) lm ON true
       WHERE (c.user_a = $1 OR c.user_b = $1) AND o.status = 'active' AND ${NOT_BLOCKED("c.user_a", "c.user_b")}
       ORDER BY COALESCE(c.last_message_at, c.created_at) DESC LIMIT 100`, [a.handle]);
    return r.rows.map((x: any) => ({ id: x.id, other: { handle: x.handle, name: x.name, seed: x.seed }, preview: x.removed_at ? "Message removed" : x.body ? x.body.slice(0, 90) : "", lastAt: x.created_at, lastMine: x.sender === a.handle, unread: x.unread }));
  }

  /** Get-or-create. Eligibility: real, visible, not blocked either way, and accepting messages. */
  @Post() @HttpCode(200)
  async start(@CurrentAuth() a: AuthCtx, @Body() b: StartDto) {
    if (b.handle === a.handle) throw new BadRequestException("cannot_message_self");
    const target = await this.repo.person(b.handle, a.handle); // hides blocked, suspended and missing users as 404
    if (!target) throw new NotFoundException();
    if (target.demo) throw new ConflictException("demo_profile");
    const [x, y] = [a.handle!, b.handle].sort();
    const existing = (await this.pg.query("SELECT id FROM messages.conversations WHERE user_a = $1 AND user_b = $2", [x, y])).rows[0];
    if (existing) return { id: existing.id };
    if (target.allowMessages === false) throw new ForbiddenException("messages_disabled");
    await this.rl.enforce(`conv:${a.accountId}`, 10, 86400);
    const r = await this.pg.query("INSERT INTO messages.conversations(user_a, user_b) VALUES($1,$2) ON CONFLICT (user_a, user_b) DO UPDATE SET user_a = EXCLUDED.user_a RETURNING id", [x, y]);
    return { id: r.rows[0].id };
  }

  @Get(":id")
  async thread(@CurrentAuth() a: AuthCtx, @Param("id", ParseUUIDPipe) id: string, @Query("before") before?: string, @Query("limit") limitRaw?: string) {
    const c = await this.mine(id, a.handle!);
    const limit = Math.min(Math.max(parseInt(limitRaw ?? "30", 10) || 30, 1), 50);
    if (before !== undefined && !/^\d{1,18}$/.test(before)) throw new BadRequestException("cursor_invalid");
    const other = (await this.pg.query("SELECT handle, name, seed, status, allow_messages FROM identity.users WHERE handle = $1", [c.other])).rows[0];
    if (!other || other.status !== "active") throw new NotFoundException();
    const rows = (await this.pg.query(
      `SELECT id, sender, body, client_id, created_at, removed_at FROM messages.messages WHERE conversation_id = $1 ${before ? "AND id < $3" : ""} ORDER BY id DESC LIMIT $2`, before ? [id, limit + 1, before] : [id, limit + 1])).rows;
    const page = rows.slice(0, limit).reverse();
    return { conversation: { id, other: { handle: other.handle, name: other.name, seed: other.seed }, canSend: other.allow_messages !== false }, messages: page.map((m: any) => shapeMsg(m, a.handle!)), nextBefore: rows.length > limit ? String(page[0].id) : null };
  }

  @Post(":id/messages") @HttpCode(201)
  async send(@CurrentAuth() a: AuthCtx, @Param("id", ParseUUIDPipe) id: string, @Body() b: SendDto) {
    const c = await this.mine(id, a.handle!);
    const body = b.body.trim();
    if (!body) throw new BadRequestException("empty_message");
    const other = (await this.pg.query("SELECT status, allow_messages FROM identity.users WHERE handle = $1", [c.other])).rows[0];
    if (!other || other.status !== "active") throw new NotFoundException();
    if (other.allow_messages === false) throw new ForbiddenException("messages_disabled");
    await this.rl.enforce(`msg:m:${a.accountId}`, 30, 60); await this.rl.enforce(`msg:d:${a.accountId}`, 600, 86400);
    const ins = await this.pg.query("INSERT INTO messages.messages(conversation_id, sender, body, client_id) VALUES($1,$2,$3,$4) ON CONFLICT (conversation_id, sender, client_id) DO NOTHING RETURNING id, sender, body, client_id, created_at, removed_at", [id, a.handle, body, b.clientId ?? null]);
    if (!ins.rowCount) { // same clientId: a retry of a message that already arrived
      const prev = (await this.pg.query("SELECT id, sender, body, client_id, created_at, removed_at FROM messages.messages WHERE conversation_id = $1 AND sender = $2 AND client_id = $3", [id, a.handle, b.clientId])).rows[0];
      return shapeMsg(prev, a.handle!);
    }
    const m = ins.rows[0];
    await this.pg.query("UPDATE messages.conversations SET last_message_at = now() WHERE id = $1", [id]);
    await this.pg.query("INSERT INTO messages.reads(conversation_id, handle, last_read_id) VALUES($1,$2,$3) ON CONFLICT (conversation_id, handle) DO UPDATE SET last_read_id = GREATEST(messages.reads.last_read_id, $3)", [id, a.handle, m.id]);
    await this.notifier.notify({ recipient: c.other, actor: a.handle, category: "messages", type: "message", title: `New message from ${await this.notifier.name(a.handle!)}`, link: `/messages/${id}`, resourceType: "conversation", resourceId: id, dedupeKey: `msg:${id}`, refresh: true }); // never includes the message text
    return shapeMsg(m, a.handle!);
  }

  @Post(":id/read") @HttpCode(204)
  async read(@CurrentAuth() a: AuthCtx, @Param("id", ParseUUIDPipe) id: string) {
    await this.mine(id, a.handle!);
    await this.pg.query("INSERT INTO messages.reads(conversation_id, handle, last_read_id) SELECT $1, $2, COALESCE(max(id), 0) FROM messages.messages WHERE conversation_id = $1 ON CONFLICT (conversation_id, handle) DO UPDATE SET last_read_id = GREATEST(messages.reads.last_read_id, EXCLUDED.last_read_id)", [id, a.handle]);
    await this.pg.query("UPDATE notifications.items SET read_at = COALESCE(read_at, now()) WHERE recipient = $1 AND dedupe_key = $2", [a.handle, `msg:${id}`]);
  }
}
