import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Req, Res, UseGuards } from "@nestjs/common";
import { IsBoolean, IsEmail, IsString, Length, MaxLength } from "class-validator";
import type { Request, Response } from "express";
import { AuthCtx, AuthService } from "./auth.service";
import { AuthGuard, CurrentAuth } from "./auth.guard";
import { Inject } from "@nestjs/common";
import { CONFIG, Config } from "./config";
import { clientIp } from "./security";

class RequestCodeDto { @IsEmail() @MaxLength(254) email: string; @IsBoolean() consent: boolean; }
class VerifyDto { @IsEmail() @MaxLength(254) email: string; @IsString() @Length(6, 6) code: string; }

@Controller("v1/auth")
export class AuthController {
  constructor(private auth: AuthService, @Inject(CONFIG) private cfg: Config) {}

  @Post("request-code") @HttpCode(202)
  async request(@Body() b: RequestCodeDto, @Req() req: Request) { await this.auth.requestCode(b.email, b.consent, clientIp(req)); return { ok: true }; }

  @Post("verify") @HttpCode(200)
  async verify(@Body() b: VerifyDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { token, isNew } = await this.auth.verify(b.email, b.code, clientIp(req), req.header("user-agent") ?? "");
    res.cookie(this.cfg.cookieName, token, { httpOnly: true, secure: this.cfg.isProd, sameSite: "lax", path: "/", maxAge: this.cfg.sessionAbsoluteMs });
    return { ok: true, isNew };
  }

  @Post("logout") @HttpCode(204) @UseGuards(AuthGuard)
  async logout(@CurrentAuth() a: AuthCtx, @Res({ passthrough: true }) res: Response) { await this.auth.logout(a.sessionId); res.clearCookie(this.cfg.cookieName, { path: "/" }); }

  @Get("session")
  session(@Req() req: Request) {
    const a = (req as any).auth as AuthCtx | undefined;
    if (!a) return { authenticated: false };
    return { authenticated: true, account: { email: a.email, isStaff: a.isStaff }, handle: a.handle, recentAuth: Date.now() - new Date(a.sessionCreatedAt).getTime() < 15 * 60_000 };
  }

  @Get("sessions") @UseGuards(AuthGuard) sessions(@CurrentAuth() a: AuthCtx) { return this.auth.listSessions(a.accountId, a.sessionId); }
  @Delete("sessions/:id") @HttpCode(204) @UseGuards(AuthGuard)
  async revoke(@CurrentAuth() a: AuthCtx, @Param("id", ParseUUIDPipe) id: string) { if (!(await this.auth.revoke(a.accountId, id))) throw new NotFoundException(); }
  @Post("sessions/revoke-others") @HttpCode(204) @UseGuards(AuthGuard)
  async others(@CurrentAuth() a: AuthCtx) { await this.auth.revokeOthers(a.accountId, a.sessionId); }
}
