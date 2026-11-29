import "reflect-metadata";
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { Config, loadConfig } from "./config";
import { internalGate, mutationGuard } from "./security";
import { AuthService } from "./auth.service";

@Catch()
class SafeErrors implements ExceptionFilter {
  private log = new Logger("Errors");
  catch(e: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse();
    if (e instanceof HttpException) return res.status(e.getStatus()).json(e.getResponse());
    const err = e as { status?: number; statusCode?: number; code?: string; type?: string };
    const http = err.statusCode ?? err.status;
    if (typeof http === "number" && http >= 400 && http < 500) return res.status(http).json({ statusCode: http, message: err.type === "entity.too.large" ? "payload_too_large" : "bad_request" }); // body-parser / http-errors
    if (["22021", "22P05", "22P02", "22001", "22003"].includes(err.code ?? "")) return res.status(400).json({ statusCode: 400, message: "bad_request" }); // malformed input rejected by Postgres
    this.log.error((e as Error)?.stack ?? String(e)); // details stay in logs, never in the response
    res.status(500).json({ statusCode: 500, message: "internal_error" });
  }
}

export async function createApp(overrides?: { config?: Partial<Config>; configure?: (b: any) => any }) {
  const config = { ...loadConfig(), ...overrides?.config };
  const mod = AppModule.register(config);
  const app = await NestFactory.create<NestExpressApplication>(mod, { logger: config.isProd ? ["error", "warn"] : ["error", "warn", "log"] });
  app.disable("x-powered-by");
  app.enableShutdownHooks(); // SIGTERM: stop accepting requests, finish in-flight ones, close the database pool
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } }, crossOriginResourcePolicy: { policy: "same-site" } }));
  app.use(internalGate(config));
  app.useBodyParser("json", { limit: "32kb" });
  app.use(cookieParser());
  app.use(mutationGuard(config));
  const auth = app.get(AuthService);
  app.use(async (req: any, _res: any, next: any) => { try { req.auth = await auth.resolve(req.cookies?.[config.cookieName]); next(); } catch (e) { next(e); } });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new SafeErrors());
  return { app, config };
}
