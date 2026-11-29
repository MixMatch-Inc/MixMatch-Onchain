import { boot, Client, reset, Ctx } from "./helpers";

describe("email OTP authentication", () => {
  let ctx: Ctx;
  beforeAll(async () => { ctx = await boot(); });
  afterAll(() => ctx.close());
  beforeEach(() => reset(ctx.pg));

  it("requires explicit consent (18+ / terms) before sending a code", async () => {
    const c = new Client(ctx);
    expect((await c.post("/v1/auth/request-code", { email: "a@example.com", consent: false })).status).toBe(422);
    expect(ctx.mail.outbox.length).toBe(0);
  });
  it("rejects malformed emails", async () => {
    expect((await new Client(ctx).post("/v1/auth/request-code", { email: "not-an-email", consent: true })).status).toBe(400);
  });
  it("answers identically for known and unknown addresses (no account enumeration)", async () => {
    const c = new Client(ctx);
    await c.login("known@example.com");
    const a = await new Client(ctx).post("/v1/auth/request-code", { email: "known@example.com", consent: true });
    const b = await new Client(ctx).post("/v1/auth/request-code", { email: "stranger@example.com", consent: true });
    expect(a.status).toBe(202); expect(b.status).toBe(202); expect(a.body).toEqual(b.body);
  });
  it("creates an account on first verification and signs in on later ones", async () => {
    const c = new Client(ctx);
    const first = await c.login("new@example.com");
    expect(first.status).toBe(200); expect(first.body.isNew).toBe(true);
    await ctx.pg.query("DELETE FROM auth.login_codes");
    const second = await new Client(ctx).login("new@example.com");
    expect(second.body.isNew).toBe(false);
    expect((await ctx.pg.query("SELECT count(*)::int n FROM identity.accounts WHERE email='new@example.com'")).rows[0].n).toBe(1);
  });
  it("normalises email case", async () => {
    const c = new Client(ctx); await c.login("Mixed.Case@Example.com");
    expect((await ctx.pg.query("SELECT email FROM identity.accounts")).rows[0].email).toBe("mixed.case@example.com");
  });
  it("issues an HttpOnly, SameSite=Lax session cookie and never returns the token in the body", async () => {
    const c = new Client(ctx);
    const r = await c.login("cookie@example.com");
    const sc = (r.headers["set-cookie"] as string[])[0];
    expect(sc).toMatch(/HttpOnly/); expect(sc).toMatch(/SameSite=Lax/); expect(sc).toMatch(/Path=\//);
    expect(JSON.stringify(r.body)).not.toContain(c.cookie.split("=")[1]);
  });
  it("rejects wrong codes with a generic error and burns the code after 5 attempts", async () => {
    const c = new Client(ctx);
    await c.post("/v1/auth/request-code", { email: "brute@example.com", consent: true });
    const real = ctx.mail.lastCode("brute@example.com")!;
    const wrong = real === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) { const r = await c.post("/v1/auth/verify", { email: "brute@example.com", code: wrong }); expect(r.status).toBe(401); expect(r.body.message).toBe("invalid_or_expired_code"); }
    expect((await c.post("/v1/auth/verify", { email: "brute@example.com", code: real })).status).toBe(401); // too late
  });
  it("still accepts the correct code on the fifth attempt", async () => {
    const c = new Client(ctx);
    await c.post("/v1/auth/request-code", { email: "fifth@example.com", consent: true });
    const real = ctx.mail.lastCode("fifth@example.com")!; const wrong = real === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) await c.post("/v1/auth/verify", { email: "fifth@example.com", code: wrong });
    expect((await c.post("/v1/auth/verify", { email: "fifth@example.com", code: real })).status).toBe(200);
  });
  it("codes are single-use", async () => {
    const c = new Client(ctx);
    await c.post("/v1/auth/request-code", { email: "once@example.com", consent: true });
    const code = ctx.mail.lastCode("once@example.com")!;
    expect((await c.post("/v1/auth/verify", { email: "once@example.com", code })).status).toBe(200);
    expect((await new Client(ctx).post("/v1/auth/verify", { email: "once@example.com", code })).status).toBe(401);
  });
  it("codes expire", async () => {
    const c = new Client(ctx);
    await c.post("/v1/auth/request-code", { email: "late@example.com", consent: true });
    const code = ctx.mail.lastCode("late@example.com")!;
    await ctx.pg.query("UPDATE auth.login_codes SET expires_at = now() - interval '1 second'");
    expect((await c.post("/v1/auth/verify", { email: "late@example.com", code })).status).toBe(401);
  });
  it("a new code supersedes the previous one", async () => {
    const c = new Client(ctx);
    await c.post("/v1/auth/request-code", { email: "twice@example.com", consent: true });
    const first = ctx.mail.lastCode("twice@example.com")!;
    await ctx.pg.query("UPDATE auth.login_codes SET created_at = now() - interval '1 minute'"); // skip the resend cooldown
    await c.post("/v1/auth/request-code", { email: "twice@example.com", consent: true });
    const second = ctx.mail.lastCode("twice@example.com")!;
    if (first !== second) expect((await c.post("/v1/auth/verify", { email: "twice@example.com", code: first })).status).toBe(401);
    expect((await c.post("/v1/auth/verify", { email: "twice@example.com", code: second })).status).toBe(200);
  });
  it("enforces a resend cooldown and a per-email hourly cap, explicitly (429) and identically for every address", async () => {
    const c = new Client(ctx);
    expect((await c.post("/v1/auth/request-code", { email: "spam@example.com", consent: true })).status).toBe(202);
    expect((await c.post("/v1/auth/request-code", { email: "spam@example.com", consent: true })).status).toBe(429); // cooldown
    expect(ctx.mail.outbox.filter((m) => m.to === "spam@example.com").length).toBe(1);
    let last = 0;
    for (let i = 0; i < 10; i++) { await ctx.pg.query("UPDATE auth.login_codes SET created_at = now() - interval '1 minute'"); last = (await c.post("/v1/auth/request-code", { email: "spam@example.com", consent: true })).status; }
    expect(last).toBe(429);
    expect(ctx.mail.outbox.filter((m) => m.to === "spam@example.com").length).toBeLessThanOrEqual(8);
    // a never-seen address is throttled the same way
    await c.post("/v1/auth/request-code", { email: "ghost@example.com", consent: true });
    expect((await c.post("/v1/auth/request-code", { email: "ghost@example.com", consent: true })).status).toBe(429);
  });
  it("allows a fresh code immediately after a successful sign-in (cooldown only throttles unused codes)", async () => {
    const c = new Client(ctx); await c.login("again@example.com");
    await c.post("/v1/auth/logout");
    const second = new Client(ctx); const r = await second.login("again@example.com");
    expect(r.status).toBe(200); expect(second.cookie).not.toBe("");
  });
  it("caps total guesses per email per day even when fresh codes keep being issued", async () => {
    const c = new Client(ctx); let last = 0;
    for (let round = 0; round < 8; round++) {
      await ctx.pg.query("DELETE FROM auth.rate_limits WHERE key NOT LIKE 'verify:email:day:%'"); // isolate the daily cap from the shorter windows
      await ctx.pg.query("UPDATE auth.login_codes SET created_at = now() - interval '1 minute'");
      await c.post("/v1/auth/request-code", { email: "patient@example.com", consent: true });
      const real = ctx.mail.lastCode("patient@example.com") ?? "000001"; const wrong = real === "000000" ? "111111" : "000000";
      for (let i = 0; i < 4; i++) last = (await c.post("/v1/auth/verify", { email: "patient@example.com", code: wrong })).status;
    }
    expect(last).toBe(429);
  });
  it("throttles verification attempts per IP", async () => {
    const c = new Client(ctx); let last = 0;
    for (let i = 0; i < 40; i++) last = (await c.post("/v1/auth/verify", { email: `x${i}@example.com`, code: "123456" })).status;
    expect(last).toBe(429);
  });
  it("stores neither codes nor session tokens in plaintext", async () => {
    const c = new Client(ctx);
    await c.post("/v1/auth/request-code", { email: "hash@example.com", consent: true });
    const code = ctx.mail.lastCode("hash@example.com")!;
    const v = await c.post("/v1/auth/verify", { email: "hash@example.com", code });
    c.cookie = (v.headers["set-cookie"] as string[])[0].split(";")[0];
    const rows = (await ctx.pg.query("SELECT code_hash FROM auth.login_codes")).rows;
    expect(rows[0].code_hash.toString("utf8")).not.toContain(code);
    const tok = c.cookie.split("=")[1];
    const s = (await ctx.pg.query("SELECT token_hash FROM auth.sessions")).rows[0].token_hash as Buffer;
    expect(s.length).toBe(32); expect(s.toString("utf8")).not.toContain(tok);
  });
  it("does not allow a disabled account to sign in", async () => {
    const c = new Client(ctx); await c.login("gone@example.com");
    await ctx.pg.query("UPDATE identity.accounts SET disabled_at = now()");
    await ctx.pg.query("DELETE FROM auth.login_codes");
    const again = new Client(ctx); await again.login("gone@example.com");
    expect(again.cookie).toBe("");
    expect((await c.get("/v1/auth/session")).body.authenticated).toBe(false); // existing sessions die too
  });
});

describe("sessions", () => {
  let ctx: Ctx;
  beforeAll(async () => { ctx = await boot(); });
  afterAll(() => ctx.close());
  beforeEach(() => reset(ctx.pg));

  it("reports unauthenticated for no cookie, garbage cookies and tampered tokens", async () => {
    const c = new Client(ctx);
    expect((await c.get("/v1/auth/session")).body).toEqual({ authenticated: false });
    c.cookie = "mm_session=garbage"; expect((await c.get("/v1/auth/session")).body.authenticated).toBe(false);
    c.cookie = "mm_session=" + "A".repeat(500); expect((await c.get("/v1/auth/session")).body.authenticated).toBe(false);
    await c.login("sess@example.com");
    const good = c.cookie; c.cookie = good.slice(0, -2) + "xx";
    expect((await c.get("/v1/auth/session")).body.authenticated).toBe(false);
  });
  it("protected endpoints return 401 without a valid session", async () => {
    const c = new Client(ctx);
    for (const [m, p] of [["get", "/v1/me"], ["get", "/v1/auth/sessions"], ["get", "/v1/me/following"], ["get", "/v1/me/booking-requests"], ["get", "/v1/discover"]] as const) {
      const r = await (c as any)[m === "get" ? "get" : "post"](p); expect([401, 404]).toContain(r.status);
    }
    expect((await c.get("/v1/me")).status).toBe(401);
    expect((await c.get("/v1/discover")).status).toBe(401);
  });
  it("logout invalidates the session server-side (replaying the old cookie fails)", async () => {
    const c = new Client(ctx); await c.login("out@example.com");
    const old = c.cookie;
    expect((await c.post("/v1/auth/logout")).status).toBe(204);
    const replay = new Client(ctx); replay.cookie = old;
    expect((await replay.get("/v1/me")).status).toBe(401);
  });
  it("expires sessions after the idle window and the absolute lifetime", async () => {
    const c = new Client(ctx); await c.login("exp@example.com");
    await ctx.pg.query("UPDATE auth.sessions SET last_seen_at = now() - interval '8 days'");
    expect((await c.get("/v1/me")).status).toBe(401);
    const d = new Client(ctx); await ctx.pg.query("DELETE FROM auth.login_codes"); await d.login("exp@example.com");
    await ctx.pg.query("UPDATE auth.sessions SET expires_at = now() - interval '1 second' WHERE id = (SELECT id FROM auth.sessions ORDER BY created_at DESC LIMIT 1)");
    expect((await d.get("/v1/me")).status).toBe(401);
  });
  it("lists sessions, revokes another session, but never someone else's", async () => {
    const a = new Client(ctx); await a.login("a1@example.com");
    await ctx.pg.query("DELETE FROM auth.login_codes");
    const a2 = new Client(ctx); await a2.login("a1@example.com");
    const list = (await a.get("/v1/auth/sessions")).body;
    expect(list.length).toBe(2); expect(list.filter((s: any) => s.current).length).toBe(1);
    const other = list.find((s: any) => !s.current);
    const b = new Client(ctx); await b.login("b1@example.com");
    expect((await b.del(`/v1/auth/sessions/${other.id}`)).status).toBe(404); // cross-user
    expect((await a.del(`/v1/auth/sessions/${other.id}`)).status).toBe(204);
    expect((await a2.get("/v1/me")).status).toBe(401);
    expect((await a.get("/v1/me")).status).toBe(200);
  });
  it("'sign out other devices' keeps only the current session", async () => {
    const a = new Client(ctx); await a.login("multi@example.com");
    await ctx.pg.query("DELETE FROM auth.login_codes");
    const b = new Client(ctx); await b.login("multi@example.com");
    expect((await a.post("/v1/auth/sessions/revoke-others")).status).toBe(204);
    expect((await b.get("/v1/me")).status).toBe(401); expect((await a.get("/v1/me")).status).toBe(200);
  });
  it("rejects a forged or malformed session id parameter", async () => {
    const a = new Client(ctx); await a.login("forge@example.com");
    expect((await a.del("/v1/auth/sessions/not-a-uuid")).status).toBe(400);
  });
});
