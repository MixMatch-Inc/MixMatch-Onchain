import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { loadConfig } from "./config";
import { JobRunner } from "./jobs/runner.service";

/** Long-running scheduler process: `node dist/worker.js`. Ticks every 30 s; shuts down cleanly on SIGTERM/SIGINT. */
async function main() {
  const config = loadConfig();
  const app = await NestFactory.createApplicationContext(AppModule.register(config), { logger: config.isProd ? ["error", "warn"] : ["error", "warn", "log"] });
  app.enableShutdownHooks();
  const runner = app.get(JobRunner);
  let stop = false, running = false;
  const shutdown = async () => { stop = true; while (running) await new Promise((r) => setTimeout(r, 100)); await app.close(); process.exit(0); };
  process.on("SIGTERM", shutdown); process.on("SIGINT", shutdown);
  console.log("MixMatch worker started");
  while (!stop) {
    running = true;
    try { const r = await runner.tick(); if (JSON.stringify(r) !== "{}") console.log(new Date().toISOString(), JSON.stringify(r)); } catch (e) { console.error("tick failed:", (e as Error).message); }
    running = false;
    await new Promise((r) => setTimeout(r, Number(process.env.WORKER_INTERVAL_MS ?? 30_000)));
  }
}
main().catch((e) => { console.error(e.message); process.exit(1); });
