import { CanActivate, createParamDecorator, ExecutionContext, ForbiddenException, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { CONFIG, Config } from "./config";
import type { AuthCtx } from "./auth.service";

export const CurrentAuth = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthCtx => ctx.switchToHttp().getRequest().auth);
export const OptionalAuth = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthCtx | null => ctx.switchToHttp().getRequest().auth ?? null);

/** A valid session is required. */
@Injectable() export class AuthGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) { if (!ctx.switchToHttp().getRequest().auth) throw new UnauthorizedException("sign_in_required"); return true; }
}
/** A valid session plus an active (not suspended) public profile is required. */
@Injectable() export class ProfileGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const a: AuthCtx | undefined = ctx.switchToHttp().getRequest().auth;
    if (!a) throw new UnauthorizedException("sign_in_required");
    if (!a.handle) throw new ForbiddenException("profile_required");
    if (!a.profileActive) throw new ForbiddenException("profile_suspended");
    return true;
  }
}
/** Staff account (flag read from the database on every request). Does not require MFA: used only by the MFA enrolment endpoints. */
@Injectable() export class StaffBaseGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const a: AuthCtx | undefined = ctx.switchToHttp().getRequest().auth;
    if (!a) throw new UnauthorizedException("sign_in_required");
    if (!a.isStaff) throw new ForbiddenException("staff_only");
    return true;
  }
}
/** Staff account with a TOTP-verified session (when MFA is required, which it always is in production). */
@Injectable() export class StaffGuard implements CanActivate {
  constructor(@Inject(CONFIG) private cfg: Config) {}
  canActivate(ctx: ExecutionContext) {
    const a: AuthCtx | undefined = ctx.switchToHttp().getRequest().auth;
    if (!a) throw new UnauthorizedException("sign_in_required");
    if (!a.isStaff) throw new ForbiddenException("staff_only");
    if (this.cfg.staffMfaRequired && !(a.mfaVerifiedAt && Date.now() - new Date(a.mfaVerifiedAt).getTime() < this.cfg.staffMfaWindowMs)) throw new ForbiddenException("mfa_required");
    return true;
  }
}

/** A session plus a profile, even a suspended one (for notifications and appeals). */
@Injectable() export class HandleGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const a: AuthCtx | undefined = ctx.switchToHttp().getRequest().auth;
    if (!a) throw new UnauthorizedException("sign_in_required");
    if (!a.handle) throw new ForbiddenException("profile_required");
    return true;
  }
}
