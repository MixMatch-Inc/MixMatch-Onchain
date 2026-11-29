import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { IsIn, IsOptional, IsString, Length, MaxLength } from "class-validator";
import { parseMusicLink } from "@mixmatch/contracts";
import { Pool } from "pg";
import { AuthCtx } from "./auth.service";
import { CurrentAuth, OptionalAuth, ProfileGuard } from "./auth.guard";
import { PG } from "./db/db.module";
import { Tasks } from "./jobs/tasks.service";
import { RateLimit } from "./ratelimit.service";
import { Repo } from "./repo";

class PostDto {
  @IsIn(["track", "artist", "album", "playlist", "note"]) kind: "track" | "artist" | "album" | "playlist" | "note";
  @IsOptional() @IsString() @MaxLength(120) title?: string;
  @IsOptional() @IsString() @MaxLength(120) artist?: string;
  @IsString() @Length(1, 500) note: string;
  @IsOptional() @IsString() @MaxLength(500) link?: string;
}

/** Validates and normalises a post body. Links are checked against the provider allow-list and are never fetched by the server. */
export function cleanPost(b: PostDto) {
  const title = (b.title ?? "").trim(), artist = (b.artist ?? "").trim(), note = b.note.trim();
  if (!note) throw new BadRequestException("note_required");
  if (b.kind !== "note" && !title) throw new BadRequestException("title_required");
  let url: string | null = null, provider: string | null = null;
  if (b.link && b.link.trim()) {
    const r = parseMusicLink(b.link);
    if (!r.ok) throw new BadRequestException(`link_${r.reason}`);
    url = r.url; provider = r.provider;
  }
  return { kind: b.kind, title, artist, note, url, provider };
}

@Controller("v1")
export class PostsController {
  constructor(@Inject(PG) private pg: Pool, private repo: Repo, private rl: RateLimit, private tasks: Tasks) {}

  /** Members-only Circles reveal posts to members only; everyone else gets 403 (the Circle itself is listed publicly). */
  @Get("circles/:slug/posts")
  async feed(@OptionalAuth() a: AuthCtx | null, @Param("slug") slug: string, @Query("cursor") cursor?: string, @Query("limit") limit?: string) {
    const c = await this.repo.circle(slug, a?.handle ?? null);
    if (!c) throw new NotFoundException();
    if (c.visibility === "members" && !c.joined) throw new ForbiddenException("members_only");
    if (cursor && !/^[0-9TZ:.\-+]+\|[\w-]{1,64}$/.test(cursor)) throw new BadRequestException("cursor_invalid");
    return this.repo.posts({ circle: slug, viewer: a?.handle ?? null, cursor, limit: Math.min(parseInt(limit ?? "20", 10) || 20, 50) });
  }

  @Get("posts/:id")
  async one(@OptionalAuth() a: AuthCtx | null, @Param("id") id: string) {
    const r = (await this.repo.posts({ id, viewer: a?.handle ?? null, limit: 1 })).items[0];
    if (!r) throw new NotFoundException(); // missing, deleted, hidden author, or private Circle: indistinguishable on purpose
    return r;
  }

  @Post("circles/:slug/posts") @HttpCode(201) @UseGuards(ProfileGuard)
  async create(@CurrentAuth() a: AuthCtx, @Param("slug") slug: string, @Body() b: PostDto) {
    const c = await this.repo.circle(slug, a.handle);
    if (!c) throw new NotFoundException();
    if (!c.joined) throw new ForbiddenException("join_required");
    const p = cleanPost(b);
    await this.rl.enforce(`post:h:${a.accountId}`, 10, 3600); await this.rl.enforce(`post:d:${a.accountId}`, 40, 86400);
    const dup = await this.pg.query(
      `SELECT 1 FROM circles.drops WHERE by = $1 AND circle = $2 AND title = $3 AND artist = $4 AND note = $5 AND COALESCE(link_url,'') = $6 AND deleted_at IS NULL AND created_at > now() - interval '10 minutes'`,
      [a.handle, slug, p.title, p.artist, p.note, p.url ?? ""]);
    if (dup.rowCount) throw new ConflictException("duplicate_post");
    const id = (await this.pg.query(
      `INSERT INTO circles.drops(id, circle, by, title, artist, note, kind, link_url, provider) VALUES (gen_random_uuid()::text,$1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [slug, a.handle, p.title, p.artist, p.note, p.kind, p.url, p.provider])).rows[0].id;
    await this.tasks.enqueue("circle_fanout", { postId: id }, `fanout:${id}`);
    return (await this.repo.posts({ id, viewer: a.handle, limit: 1 })).items[0];
  }

  @Patch("posts/:id") @UseGuards(ProfileGuard)
  async edit(@CurrentAuth() a: AuthCtx, @Param("id") id: string, @Body() b: PostDto) {
    const p = cleanPost(b);
    const r = await this.pg.query(
      `UPDATE circles.drops SET kind=$3, title=$4, artist=$5, note=$6, link_url=$7, provider=$8, edited_at=now() WHERE id=$1 AND by=$2 AND deleted_at IS NULL RETURNING id`,
      [id, a.handle, p.kind, p.title, p.artist, p.note, p.url, p.provider]);
    if (!r.rowCount) throw new NotFoundException(); // not the author, or already deleted: same answer
    return (await this.repo.posts({ id, viewer: a.handle, limit: 1 })).items[0];
  }

  @Delete("posts/:id") @HttpCode(204) @UseGuards(ProfileGuard)
  async remove(@CurrentAuth() a: AuthCtx, @Param("id") id: string) {
    const r = await this.pg.query("UPDATE circles.drops SET deleted_at = now() WHERE id=$1 AND by=$2 AND deleted_at IS NULL RETURNING id", [id, a.handle]);
    if (!r.rowCount) throw new NotFoundException();
  }
}
