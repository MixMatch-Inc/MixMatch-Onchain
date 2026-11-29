import request from "supertest";
import { execSync } from "child_process";
import { loadConfig } from "../src/config";
import { boot, Client, reset, Ctx, ORIGIN, makeUser } from "./helpers";

describe("security baseline", () => {
  let ctx: Ctx;
  beforeAll(async () => { ctx = await boot(); });
  afterAll(() => ctx.close());
  beforeEach(() => reset(ctx.pg));

  it("sets hardening headers and hides the framework", async () => {
    const r = await request(ctx.http).get("/health");
    expect(r.headers["x-powered-by"]).toBeUndefined();
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
    expect(r.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(r.headers["strict-transport-security"]).toBeDefined();
  });
  it("rejects state-changing requests with a missing or foreign Origin (CSRF)", async () => {
    const c = new Client(ctx);
    expect((await c.req("post", "/v1/auth/request-code", { email: "a@example.com", consent: true }, { origin: null })).status).toBe(403);
    expect((await c.req("post", "/v1/auth/request-code", { email: "a@example.com", consent: true }, { origin: "https://evil.example" })).status).toBe(403);
  });
  it("rejects non-JSON mutation bodies (simple cross-site form posts)", async () => {
    const r = await request(ctx.http).post("/v1/auth/request-code").set("Origin", ORIGIN).set("Content-Type", "text/plain").send('{"email":"a@example.com","consent":true}');
    expect(r.status).toBe(415);
  });
  it("caps request body size", async () => {
    const r = await request(ctx.http).post("/v1/auth/request-code").set("Origin", ORIGIN).send({ email: "a@example.com", consent: true, pad: "x".repeat(40_000) });
    expect(r.status).toBe(413);
  });
  it("rejects unknown fields (mass-assignment guard)", async () => {
    const u = await makeUser(ctx, "massassign");
    const r = await u.client.patch("/v1/me/profile", { name: "x", city: "lagos", roles: ["dj"], bio: "", handle: "someoneelse", status: "active", kind: "demo" });
    expect(r.status).toBe(400);
  });
  it("never leaks internals in 500 responses", async () => {
    const r = await request(ctx.http).get("/v1/circles/%00bad");
    expect([404, 400]).toContain(r.status);
    expect(JSON.stringify(r.body)).not.toMatch(/stack|pg|select|postgres/i);
  });
  it("anonymous users cannot create bookings or gigs (regression: booking was unauthenticated)", async () => {
    const c = new Client(ctx);
    expect((await c.post("/v1/booking-requests", { handle: "dele.beats", date: "2099-01-01", budget: 1, message: "x" })).status).toBe(401);
    expect((await c.post("/v1/opportunities", {})).status).toBe(401);
  });
  it("rejects past dates and absurd budgets on bookings (regression)", async () => {
    const a = await makeUser(ctx, "bookerone");
    const past = await a.client.post("/v1/booking-requests", { handle: "dele.beats", date: "1999-01-01", budget: 1, message: "x" });
    const huge = await a.client.post("/v1/booking-requests", { handle: "dele.beats", date: "2099-01-01", budget: 99_999_999_999, message: "x" });
    expect(past.status).toBe(400); expect(huge.status).toBe(400);
  });
});

describe("production configuration fails closed", () => {
  const prod = { NODE_ENV: "production" };
  const withEnv = (e: Record<string, string | undefined>, fn: () => void) => {
    const old = { ...process.env }; Object.keys(process.env).forEach((k) => delete process.env[k]); Object.assign(process.env, e);
    try { fn(); } finally { Object.keys(process.env).forEach((k) => delete process.env[k]); Object.assign(process.env, old); }
  };
  it("requires an explicit database TLS mode and forbids disabling staff MFA", () => {
    const base = { ...prod, DATABASE_URL: "postgres://x", AUTH_SECRET: "s".repeat(40), WEB_ORIGIN: "https://x.example", INTERNAL_PROXY_KEY: "k".repeat(30) };
    withEnv(base, () => expect(() => loadConfig()).toThrow(/DATABASE_SSL/));
    withEnv({ ...base, DATABASE_SSL: "maybe" }, () => expect(() => loadConfig()).toThrow(/DATABASE_SSL/));
    withEnv({ ...base, DATABASE_SSL: "require", STAFF_MFA_REQUIRED: "false" }, () => expect(() => loadConfig()).toThrow(/STAFF_MFA_REQUIRED/));
    withEnv({ ...base, DATABASE_SSL: "require" }, () => { const c = loadConfig(); expect(c.staffMfaRequired).toBe(true); expect(c.emailNotifications).toBe(false); });
  });
  it("refuses to start without explicit secrets", () => withEnv(prod, () => expect(() => loadConfig()).toThrow(/AUTH_SECRET|DATABASE_URL/)));
  it("rejects a weak AUTH_SECRET, http origins and a short internal key", () => {
    const base = { ...prod, DATABASE_URL: "postgres://x", DATABASE_SSL: "require", AUTH_SECRET: "short", WEB_ORIGIN: "https://x.example", INTERNAL_PROXY_KEY: "k".repeat(30) };
    withEnv(base, () => expect(() => loadConfig()).toThrow(/AUTH_SECRET/));
    withEnv({ ...base, AUTH_SECRET: "s".repeat(40), WEB_ORIGIN: "http://x.example" }, () => expect(() => loadConfig()).toThrow(/https/));
    withEnv({ ...base, AUTH_SECRET: "s".repeat(40), INTERNAL_PROXY_KEY: "short" }, () => expect(() => loadConfig()).toThrow(/INTERNAL_PROXY_KEY/));
  });
  it("disables demo data by default in production, and never silently enables it", () => {
    withEnv({ ...prod, DATABASE_URL: "postgres://x", DATABASE_SSL: "verify-full", AUTH_SECRET: "s".repeat(40), WEB_ORIGIN: "https://x.example", INTERNAL_PROXY_KEY: "k".repeat(30) }, () => expect(loadConfig().demoData).toBe(false));
  });
  it("demo seed script refuses to run in production", () => {
    let failed = false;
    try { execSync("pnpm run seed:demo", { env: { ...process.env, NODE_ENV: "production", DATABASE_URL: "postgres://nope" }, stdio: "pipe", cwd: __dirname + "/.." }); } catch (e: any) { failed = true; expect(String(e.stderr ?? e.stdout)).toMatch(/Refusing/); }
    expect(failed).toBe(true);
  });
});

describe("internal gate (production topology)", () => {
  let ctx: Ctx; const KEY = "k".repeat(30);
  beforeAll(async () => { ctx = await boot({ isProd: true, internalKey: KEY, cookieName: "__Host-mm_session", demoData: false }); });
  afterAll(() => ctx.close());
  it("only the web tier (with the shared key) can reach the API; /health stays open", async () => {
    expect((await request(ctx.http).get("/v1/cities")).status).toBe(403);
    expect((await request(ctx.http).get("/v1/cities").set("x-internal-key", "wrong".repeat(6))).status).toBe(403);
    expect((await request(ctx.http).get("/v1/cities").set("x-internal-key", KEY)).status).toBe(200);
    expect((await request(ctx.http).get("/health")).status).toBe(200);
  });
  it("sets a __Host- prefixed Secure HttpOnly SameSite=Lax cookie", async () => {
    await reset(ctx.pg);
    const h = { "x-internal-key": KEY, "x-client-ip": "203.0.113.9" };
    await request(ctx.http).post("/v1/auth/request-code").set("Origin", ORIGIN).set(h).send({ email: "prod@example.com", consent: true });
    const code = ctx.mail.lastCode("prod@example.com");
    const r = await request(ctx.http).post("/v1/auth/verify").set("Origin", ORIGIN).set(h).send({ email: "prod@example.com", code });
    const c = (r.headers["set-cookie"] as unknown as string[])[0];
    expect(c).toMatch(/^__Host-mm_session=/); expect(c).toMatch(/HttpOnly/); expect(c).toMatch(/Secure/); expect(c).toMatch(/SameSite=Lax/); expect(c).toMatch(/Path=\//); expect(c).not.toMatch(/Domain=/);
  });
  it("does not serve demo people when demo data is off", async () => {
    const r = await request(ctx.http).get("/v1/people").set("x-internal-key", KEY);
    expect(r.body).toEqual([]);
    const o = await request(ctx.http).get("/v1/opportunities").set("x-internal-key", KEY);
    expect(o.body).toEqual([]);
  });
  it("rate limits by the forwarded client IP, so one abuser does not lock out everyone", async () => {
    await reset(ctx.pg);
    const send = (ip: string, n: number) => request(ctx.http).post("/v1/auth/request-code").set("Origin", ORIGIN).set({ "x-internal-key": KEY, "x-client-ip": ip }).send({ email: `u${n}@example.com`, consent: true });
    for (let i = 0; i < 20; i++) expect((await send("198.51.100.1", i)).status).toBe(202);
    expect((await send("198.51.100.1", 99)).status).toBe(429);
    expect((await send("198.51.100.2", 100)).status).toBe(202);
  });
});
