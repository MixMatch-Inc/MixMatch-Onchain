import { BadRequestException, Controller, Get, NotFoundException, Param, UseGuards } from "@nestjs/common";
import { AuthCtx } from "./auth.service";
import { CurrentAuth, ProfileGuard } from "./auth.guard";
import { MixDrops } from "./jobs/mixdrop.service";

@Controller("v1/me/mixdrops")
@UseGuards(ProfileGuard)
export class MixDropController {
  constructor(private mixdrops: MixDrops) {}
  @Get() list(@CurrentAuth() a: AuthCtx) { return this.mixdrops.list(a.handle!); }
  /** `latest` or a release date (YYYY-MM-DD). Only your own editions are ever readable: the handle comes from the session. */
  @Get(":week")
  async one(@CurrentAuth() a: AuthCtx, @Param("week") week: string) {
    if (week === "latest") { const l = (await this.mixdrops.list(a.handle!))[0]; if (!l) throw new NotFoundException(); week = l.weekStart; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) throw new BadRequestException("week_invalid");
    const v = await this.mixdrops.view(a.handle!, week);
    if (!v) throw new NotFoundException();
    return v;
  }
}
