import { timingSafeEqual } from "crypto";
import type { NextFunction, Request, Response } from "express";
import type { Config } from "./config";

export const safeEqual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** Only the web tier may call the API in production: it presents a shared key and forwards the real client IP. */
export function internalGate(cfg: Config) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.header("x-internal-key") ?? "";
    const ok = !!cfg.internalKey && safeEqual(key, cfg.internalKey);
    if (cfg.isProd && !ok && req.path !== "/health" && req.path !== "/ready") return res.status(403).json({ statusCode: 403, message: "forbidden" });
    (req as any).trustedProxy = ok;
    next();
  };
}
export function clientIp(req: Request): string {
  const fwd = (req as any).trustedProxy ? req.header("x-client-ip") : undefined;
  return (fwd && /^[0-9a-fA-F:.]{3,45}$/.test(fwd) ? fwd : req.socket.remoteAddress) ?? "unknown";
}

/** CSRF defence for cookie-authenticated and login endpoints: mutations need a JSON body and an allowed Origin. */
export function mutationGuard(cfg: Config) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const origin = req.header("origin");
    if (!origin || !cfg.webOrigins.includes(origin)) return res.status(403).json({ statusCode: 403, message: "origin_not_allowed" });
    const hasBody = Number(req.header("content-length") ?? 0) > 0;
    if (hasBody && !(req.header("content-type") ?? "").toLowerCase().startsWith("application/json")) return res.status(415).json({ statusCode: 415, message: "json_required" });
    next();
  };
}
