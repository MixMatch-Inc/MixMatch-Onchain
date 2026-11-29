// On-demand job runner for development, tests and operations.
//   pnpm --filter @mixmatch/api job tick                      run one scheduler tick now
//   pnpm --filter @mixmatch/api job mixdrop [--now=ISO] [--handle=h]   generate (and deliver) the Mix Drop for the week containing --now
// Not available as an HTTP endpoint. In production the worker process runs this on a schedule.
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module";
import { loadConfig } from "../src/config";
import { MixDrops } from "../src/jobs/mixdrop.service";
import { JobRunner } from "../src/jobs/runner.service";

(async () => {
  const [cmd = "tick", ...rest] = process.argv.slice(2);
  const arg = (k: string) => rest.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
  const app = await NestFactory.createApplicationContext(AppModule.register(loadConfig()), { logger: ["error"] });
  try {
    if (cmd === "tick") console.log(JSON.stringify(await app.get(JobRunner).tick(arg("now") ? new Date(arg("now")!) : new Date())));
    else if (cmd === "mixdrop") { const m = app.get(MixDrops); const gen = await m.generateDue(arg("now") ? new Date(arg("now")!) : new Date(), arg("handle")); console.log(JSON.stringify({ ...gen, ...(await m.deliverPending()) })); }
    else throw new Error("unknown command");
  } finally { await app.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
