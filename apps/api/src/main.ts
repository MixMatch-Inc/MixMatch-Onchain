import { createApp } from "./app.factory";

createApp().then(async ({ app, config }) => {
  await app.listen(config.port, process.env.API_HOST ?? "127.0.0.1"); // containers set API_HOST=0.0.0.0; the port is never published, and production requests need the internal key
  console.log(`MixMatch API on ${process.env.API_HOST ?? "127.0.0.1"}:${config.port} (${config.isProd ? "production" : "development"}, demo data ${config.demoData ? "ON" : "off"})`);
}).catch((e) => { console.error(e.message); process.exit(1); });
