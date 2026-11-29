import request from "supertest";
import { Pool } from "pg";
import { createApp } from "../src/app.factory";
import { Mailer, MemoryMailer } from "../src/mail";
import type { Config } from "../src/config";

export const ORIGIN = "http://localhost:3000";
export const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgres://mixmatch:mixmatch_dev@localhost:5439/mixmatch_test";

export interface Ctx { app: any; http: any; mail: MemoryMailer; pg: Pool; config: Config; close: () => Promise<void> }
export async function boot(config: Partial<Config> = {}): Promise<Ctx> {
  const { app, config: cfg } = await createApp({ config: { databaseUrl: TEST_DB, demoData: true, isProd: false, staffMfaRequired: false, emailNotifications: true, cookieName: "mm_session", mail: { transport: "memory", host: "", port: 0, from: "t" }, ...config } as Partial<Config> });
  await app.init();
  const pg = new Pool({ connectionString: TEST_DB });
  const ctx: Ctx = { app, http: app.getHttpServer(), mail: app.get(Mailer) as MemoryMailer, pg, config: cfg, close: async () => { await app.close(); await pg.end(); } };
  return ctx;
}
/** Remove all real (non-demo) user data between tests; demo + launch content stays. */
export async function reset(pg: Pool) {
  await pg.query("DELETE FROM jobs.tasks; DELETE FROM mixdrop.editions; DELETE FROM moderation.reports; DELETE FROM moderation.decisions;");
  await pg.query("DELETE FROM identity.accounts");
  await pg.query("DELETE FROM auth.login_codes; DELETE FROM auth.rate_limits; DELETE FROM auth.audit_events; DELETE FROM moderation.reports");
  await pg.query("DELETE FROM circles.members WHERE handle IN (SELECT handle FROM identity.users WHERE kind='real')");
  await pg.query("DELETE FROM social.saved_drops; DELETE FROM social.follows; DELETE FROM social.blocks");
}

export class Client {
  cookie = "";
  constructor(private ctx: Ctx, private ip = "10.0.0.1") {}
  req(method: "get" | "post" | "put" | "patch" | "delete", path: string, body?: unknown, opts: { origin?: string | null; headers?: Record<string, string> } = {}) {
    let r = (request(this.ctx.http) as any)[method](path);
    if (method !== "get") r = r.set("Origin", opts.origin === undefined ? ORIGIN : opts.origin ?? "");
    if (this.cookie) r = r.set("Cookie", this.cookie);
    for (const [k, v] of Object.entries(opts.headers ?? {})) r = r.set(k, v);
    if (opts.origin === null) r = r.unset("Origin");
    return body === undefined ? r : r.send(body);
  }
  get = (p: string) => this.req("get", p);
  post = (p: string, b?: unknown) => this.req("post", p, b ?? {});
  put = (p: string, b?: unknown) => this.req("put", p, b);
  patch = (p: string, b?: unknown) => this.req("patch", p, b ?? {});
  del = (p: string, b?: unknown) => this.req("delete", p, b);

  async login(email: string, consent = true) {
    await this.req("post", "/v1/auth/request-code", { email, consent });
    const code = this.ctx.mail.lastCode(email.toLowerCase())!;
    const r = await this.req("post", "/v1/auth/verify", { email, code });
    const set: string[] = r.headers["set-cookie"] ?? [];
    const c = set.find((x) => x.startsWith(this.ctx.config.cookieName + "="));
    if (c) this.cookie = c.split(";")[0];
    return r;
  }
}

const CITY = "lagos";
export const ARTISTS5 = ["Tems", "Amaarae", "Santi", "Cruel Santino", "Lojay"];
/** Full account: sign in, create profile and Soundprint. */
export async function makeUser(ctx: Ctx, handle: string, opts: { roles?: string[]; available?: boolean; city?: string; discoverable?: boolean } = {}) {
  const c = new Client(ctx);
  const email = `${handle.replace(/[._]/g, "")}@example.com`;
  await c.login(email);
  const p = await c.post("/v1/me/profile", { handle, name: handle.toUpperCase().slice(0, 20), city: opts.city ?? CITY, roles: opts.roles ?? ["dj"], bio: "test", available: opts.available ?? true, discoverable: opts.discoverable ?? true });
  if (p.status !== 201 && p.status !== 200 && p.status !== 201) throw new Error("profile failed " + p.status + JSON.stringify(p.body));
  const s = await c.put("/v1/me/soundprint", { artists: ARTISTS5, moods: ["late-night"], intent: ["discover"], anthemTitle: "Free Mind", anthemArtist: "Tems", obsession: "bass" });
  if (s.status !== 200) throw new Error("soundprint failed " + JSON.stringify(s.body));
  return { client: c, email, handle };
}
