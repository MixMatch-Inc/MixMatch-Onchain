import { Controller, Get, NotFoundException, Query, UseGuards } from "@nestjs/common";
import { compat } from "@mixmatch/contracts";
import { AuthCtx } from "./auth.service";
import { CurrentAuth, ProfileGuard } from "./auth.guard";
import { Repo } from "./repo";

@Controller("v1/discover")
export class DiscoverController {
  constructor(private repo: Repo) {}
  /** Ranked against the *session's* Soundprint. There is no client-supplied identity. */
  @Get() @UseGuards(ProfileGuard)
  async discover(@CurrentAuth() a: AuthCtx, @Query("city") city?: string, @Query("role") role?: string) {
    const [me, all, artists] = await Promise.all([this.repo.own(a.handle!), this.repo.people({ city, role }, a.handle), this.repo.artists()]);
    if (!me) throw new NotFoundException();
    return all.filter((p) => p.handle !== me.handle).map((person) => ({ person, compat: compat(me, person, artists) })).sort((x, y) => y.compat.score - x.compat.score);
  }
}
