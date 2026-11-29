import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Inject, NotFoundException, Param, ParseIntPipe, Post, Query, UseGuards } from "@nestjs/common";
import { IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from "class-validator";
import { Pool } from "pg";
import { AuthCtx } from "./auth.service";
import { CurrentAuth, ProfileGuard } from "./auth.guard";
import { PG } from "./db/db.module";
import { RateLimit } from "./ratelimit.service";
import { Repo } from "./repo";
import { Notifier } from "./notifier.service";
import { assertFutureDate, isPgUnique } from "./validators";

class BookingDto {
  @IsString() @Matches(/^[a-z0-9._]{3,30}$/) handle: string;
  @IsString() date: string;
  @IsInt() @Min(0) @Max(100_000_000) budget: number;
  @IsString() @Length(1, 600) message: string;
}
class RespondDto { @IsIn(["accept", "decline"]) action: "accept" | "decline"; @IsOptional() @IsString() @MaxLength(300) note?: string; }

const SELECT = `SELECT r.id, r.handle AS recipient, r.requester, r.event_date::text AS date, r.budget, r.message, r.status, r.response_note, r.created_at, r.responded_at,
  ru.name AS recipient_name, ru.seed AS recipient_seed, qu.name AS requester_name, qu.seed AS requester_seed
  FROM bookings.requests r JOIN identity.users ru ON ru.handle = r.handle JOIN identity.users qu ON qu.handle = r.requester`;
const shape = (r: any) => ({ id: String(r.id), recipient: { handle: r.recipient, name: r.recipient_name, seed: r.recipient_seed }, requester: { handle: r.requester, name: r.requester_name, seed: r.requester_seed }, date: r.date, budget: r.budget, message: r.message, status: r.status, responseNote: r.response_note, createdAt: r.created_at, respondedAt: r.responded_at });

@Controller("v1/booking-requests")
@UseGuards(ProfileGuard)
export class BookingsController {
  constructor(@Inject(PG) private pg: Pool, private repo: Repo, private rl: RateLimit, private notifier: Notifier) {}

  @Post() @HttpCode(201)
  async create(@CurrentAuth() a: AuthCtx, @Body() b: BookingDto) {
    assertFutureDate(b.date);
    if (b.handle === a.handle) throw new BadRequestException("cannot_book_self");
    await this.rl.enforce(`book:${a.accountId}`, 10, 86400);
    const target = await this.repo.person(b.handle, a.handle); // hides blocked/suspended/missing as 404
    if (!target) throw new NotFoundException();
    if (target.available !== true) throw new ConflictException("not_taking_bookings");
    try {
      const r = await this.pg.query("INSERT INTO bookings.requests(handle, requester, event_date, budget, message) VALUES($1,$2,$3,$4,$5) RETURNING id", [b.handle, a.handle, b.date, b.budget, b.message.trim()]);
      const id = String(r.rows[0].id);
      await this.notifier.notify({ recipient: b.handle, actor: a.handle, category: "bookings", type: "booking_request", title: `${await this.notifier.name(a.handle!)} sent you a booking inquiry`, body: b.message.trim().slice(0, 120), link: "/inbox", resourceType: "booking", resourceId: id, dedupeKey: `booking:${id}` });
      return { id };
    } catch (e) { if (isPgUnique(e)) throw new ConflictException("already_pending"); throw e; }
  }

  @Get()
  async list(@CurrentAuth() a: AuthCtx, @Query("box") box: string) {
    if (box !== "sent" && box !== "received") throw new BadRequestException("box_invalid");
    const col = box === "sent" ? "r.requester" : "r.handle";
    return (await this.pg.query(`${SELECT} WHERE ${col} = $1 ORDER BY r.created_at DESC LIMIT 100`, [a.handle])).rows.map(shape);
  }

  /** Only the recipient may answer, only while pending. Non-participants get 404 (existence is not revealed). */
  @Post(":id/respond") @HttpCode(200)
  async respond(@CurrentAuth() a: AuthCtx, @Param("id", ParseIntPipe) id: number, @Body() b: RespondDto) {
    const r = await this.pg.query("UPDATE bookings.requests SET status=$3, responded_at=now(), response_note=$4 WHERE id=$1 AND handle=$2 AND status='pending' RETURNING id", [id, a.handle, b.action === "accept" ? "accepted" : "declined", b.note?.trim() || null]);
    if (!r.rowCount) await this.explain(id, a.handle!, "recipient");
    const who = (await this.pg.query("SELECT requester FROM bookings.requests WHERE id=$1", [id])).rows[0]?.requester;
    if (who) await this.notifier.notify({ recipient: who, actor: a.handle, category: "bookings", type: "booking_response", title: `${await this.notifier.name(a.handle!)} ${b.action === "accept" ? "accepted" : "declined"} your booking inquiry`, link: "/inbox", resourceType: "booking", resourceId: String(id), dedupeKey: `booking:${id}:${b.action}` });
    return { ok: true };
  }
  @Post(":id/cancel") @HttpCode(200)
  async cancel(@CurrentAuth() a: AuthCtx, @Param("id", ParseIntPipe) id: number) {
    const r = await this.pg.query("UPDATE bookings.requests SET status='cancelled', responded_at=now() WHERE id=$1 AND requester=$2 AND status='pending' RETURNING id", [id, a.handle]);
    if (!r.rowCount) await this.explain(id, a.handle!, "requester");
    const to = (await this.pg.query("SELECT handle FROM bookings.requests WHERE id=$1", [id])).rows[0]?.handle;
    if (to) await this.notifier.notify({ recipient: to, actor: a.handle, category: "bookings", type: "booking_cancelled", title: `${await this.notifier.name(a.handle!)} cancelled a booking inquiry`, link: "/inbox", resourceType: "booking", resourceId: String(id), dedupeKey: `booking:${id}:cancelled` });
    return { ok: true };
  }
  private async explain(id: number, handle: string, role: "recipient" | "requester") {
    const col = role === "recipient" ? "handle" : "requester";
    const x = await this.pg.query(`SELECT status FROM bookings.requests WHERE id=$1 AND ${col}=$2`, [id, handle]);
    if (!x.rowCount) throw new NotFoundException();
    throw new ConflictException("not_pending");
  }
}
