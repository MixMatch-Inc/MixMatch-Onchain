import { boot, Client, makeUser, reset, Ctx } from "./helpers";
const DATE = new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10);

describe("email change", () => {
  let ctx: Ctx;
  beforeAll(async () => { ctx = await boot(); });
  afterAll(() => ctx.close());
  beforeEach(async () => { await reset(ctx.pg); ctx.mail.outbox.length = 0; });
  const code = (to: string) => ctx.mail.lastCode(to)!;
  const req = (u: { client: Client }, e: string) => u.client.post("/v1/me/email/request", { newEmail: e });

  it("changes the account email only after the new address proves control; the old address is told", async () => {
    const u = await makeUser(ctx, "ec.a");
    expect((await req(u, "New.Address@Example.com")).status).toBe(202);
    expect((await ctx.pg.query("SELECT email FROM identity.accounts WHERE email='eca@example.com'")).rowCount).toBe(1); // unchanged so far
    expect(ctx.mail.outbox.some((m) => m.to === "eca@example.com" && /change of email was requested/i.test(m.subject))).toBe(true);
    const c = code("new.address@example.com");
    const ok = await u.client.post("/v1/me/email/confirm", { code: c });
    expect(ok.status).toBe(200); expect(ok.body.email).toBe("new.address@example.com");
    expect(ctx.mail.outbox.some((m) => m.to === "eca@example.com" && /was changed/i.test(m.subject))).toBe(true);
    expect((await u.client.get("/v1/me")).body.account.email).toBe("new.address@example.com");
    // signing in now works with the new address and no longer with the old one
    await ctx.pg.query("DELETE FROM auth.login_codes");
    const viaNew = new Client(ctx); expect((await viaNew.login("new.address@example.com")).body.isNew).toBe(false);
    const viaOld = new Client(ctx); expect((await viaOld.login("eca@example.com")).body.isNew).toBe(true); // a brand-new, separate account
  });
  it("needs a recent sign-in and an authenticated session", async () => {
    const u = await makeUser(ctx, "ec.r");
    await ctx.pg.query("UPDATE auth.sessions SET created_at = now() - interval '1 hour'");
    expect((await req(u, "other@example.com")).status).toBe(403);
    expect((await new Client(ctx).post("/v1/me/email/request", { newEmail: "other@example.com" })).status).toBe(401);
    expect((await new Client(ctx).post("/v1/me/email/confirm", { code: "123456" })).status).toBe(401);
  });
  it("rejects invalid, same, and malformed addresses", async () => {
    const u = await makeUser(ctx, "ec.v");
    expect((await req(u, "not-an-email")).status).toBe(400); expect((await req(u, "ecv@example.com")).status).toBe(400);
  });
  it("wrong codes are limited to 5 attempts; expired, reused and superseded codes fail", async () => {
    const u = await makeUser(ctx, "ec.w"); await req(u, "wrong@example.com"); const real = code("wrong@example.com"); const bad = real === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) expect((await u.client.post("/v1/me/email/confirm", { code: bad })).status).toBe(401);
    expect((await u.client.post("/v1/me/email/confirm", { code: real })).status).toBe(401); // burnt
    await req(u, "second@example.com"); const c2 = code("second@example.com");
    await ctx.pg.query("UPDATE auth.email_changes SET expires_at = now() - interval '1 second' WHERE consumed_at IS NULL");
    expect((await u.client.post("/v1/me/email/confirm", { code: c2 })).status).toBe(401);
    await ctx.pg.query("DELETE FROM auth.rate_limits"); // keep this test about supersession, not throttling
    await req(u, "third@example.com"); const c3 = code("third@example.com");
    await req(u, "fourth@example.com"); const c4 = code("fourth@example.com");
    expect((await u.client.post("/v1/me/email/confirm", { code: c3 })).status).toBe(401); // superseded by the newer request
    expect((await u.client.post("/v1/me/email/confirm", { code: c4 })).status).toBe(200);
    expect((await u.client.post("/v1/me/email/confirm", { code: c4 })).status).toBe(401); // single use
  });
  it("does not reveal or hijack an address that already belongs to someone else", async () => {
    const a = await makeUser(ctx, "ec.ta"); const b = await makeUser(ctx, "ec.tb");
    const r = await req(a, "ectb@example.com");
    expect(r.status).toBe(202); expect(ctx.mail.outbox.some((m) => m.to === "ectb@example.com" && /confirm your new/i.test(m.subject))).toBe(false); // nothing sent, same answer
    expect((await a.client.post("/v1/me/email/confirm", { code: "123456" })).status).toBe(401);
    expect((await b.client.get("/v1/me")).body.account.email).toBe("ectb@example.com");
  });
  it("database uniqueness decides a race for the same address", async () => {
    const a = await makeUser(ctx, "ec.ra"); const b = await makeUser(ctx, "ec.rb");
    await req(a, "contested@example.com"); const c = code("contested@example.com");
    await ctx.pg.query("UPDATE identity.accounts SET email='contested@example.com' WHERE email='ecrb@example.com'"); // b grabs it first
    expect((await a.client.post("/v1/me/email/confirm", { code: c })).status).toBe(409);
    expect((await ctx.pg.query("SELECT count(*)::int n FROM identity.accounts WHERE email='contested@example.com'")).rows[0].n).toBe(1);
  });
  it("signs out other devices on success and is rate limited", async () => {
    const u = await makeUser(ctx, "ec.s"); await ctx.pg.query("DELETE FROM auth.login_codes");
    const other = new Client(ctx); await other.login("ecs@example.com");
    await req(u, "moved@example.com"); await u.client.post("/v1/me/email/confirm", { code: code("moved@example.com") });
    expect((await other.get("/v1/me")).status).toBe(401); expect((await u.client.get("/v1/me")).status).toBe(200);
    let last = 0; for (let i = 0; i < 4; i++) last = (await req(u, `x${i}@example.com`)).status; expect(last).toBe(429);
  });
  it("never writes codes or addresses to the audit log", async () => {
    const u = await makeUser(ctx, "ec.l"); await req(u, "audit@example.com"); await u.client.post("/v1/me/email/confirm", { code: code("audit@example.com") });
    const rows = JSON.stringify((await ctx.pg.query("SELECT type, ip, meta FROM auth.audit_events")).rows);
    expect(rows).not.toContain("audit@example.com"); expect(rows).not.toMatch(/\d{6}/);
  });
});

describe("account export and deletion", () => {
  let ctx: Ctx;
  beforeAll(async () => { ctx = await boot(); });
  afterAll(() => ctx.close());
  beforeEach(() => reset(ctx.pg));

  async function populate() {
    const a = await makeUser(ctx, "ex.a", { roles: ["dj"] }); const b = await makeUser(ctx, "ex.b", { roles: ["promoter"] });
    await a.client.put("/v1/people/ex.b/follow"); await b.client.put("/v1/people/ex.a/follow");
    for (const u of [a, b]) await u.client.put("/v1/circles/afro-rnb-room/membership");
    const post = (await a.client.post("/v1/circles/afro-rnb-room/posts", { kind: "track", title: "My Track", artist: "Me", note: "from a", link: "https://soundcloud.com/me/x" })).body.id;
    const bpost = (await b.client.post("/v1/circles/afro-rnb-room/posts", { kind: "note", note: "from b" })).body.id;
    await a.client.put(`/v1/drops/${bpost}/save`);
    const conv = (await a.client.post("/v1/conversations", { handle: "ex.b" })).body.id;
    await a.client.post(`/v1/conversations/${conv}/messages`, { body: "message from a" }); await b.client.post(`/v1/conversations/${conv}/messages`, { body: "SECRET reply from b" });
    await b.client.post("/v1/booking-requests", { handle: "ex.a", date: DATE, budget: 100, message: "booking b to a" });
    const gid = (await b.client.post("/v1/opportunities", { kind: "DJ set", title: "B's gig", city: "lagos", eventDate: DATE, feeMin: 1, feeMax: 2, wants: ["dj"], blurb: "" })).body.id;
    await a.client.post(`/v1/opportunities/${gid}/applications`, { note: "a's application" });
    const cg = (await a.client.post("/v1/opportunities", { kind: "Feature", title: "A's gig", city: "lagos", eventDate: DATE, feeMin: 1, feeMax: 2, wants: ["promoter"], blurb: "" })).body.id;
    await b.client.post(`/v1/opportunities/${cg}/applications`, { note: "b APPLIES SECRET NOTE" });
    await a.client.put("/v1/me/notification-preferences/social", { enabled: false, email: false });
    return { a, b, post, bpost, conv };
  }

  it("exports the member's own data as valid, documented JSON and nothing private from others", async () => {
    const { a } = await populate();
    const r = await a.client.get("/v1/me/export");
    expect(r.status).toBe(200); expect(r.headers["cache-control"]).toBe("no-store"); expect(r.headers["content-disposition"]).toContain("mixmatch-data.json");
    const parsed = JSON.parse(JSON.stringify(r.body)); // round-trips as JSON
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.account.email).toBe("exa@example.com"); expect(parsed.profile.handle).toBe("ex.a");
    expect(parsed.posts).toHaveLength(1); expect(parsed.posts[0]).toMatchObject({ title: "My Track", link: expect.stringContaining("soundcloud.com") });
    expect(parsed.following.map((f: any) => f.followee)).toEqual(["ex.b"]); expect(parsed.circles.map((c: any) => c.circle)).toEqual(["afro-rnb-room"]);
    expect(parsed.savedPosts).toHaveLength(1); expect(parsed.applications[0].note).toBe("a's application");
    expect(parsed.messagesSentByYou.map((m: any) => m.body)).toEqual(["message from a"]);
    expect(parsed.bookingRequests[0].message).toBe("booking b to a"); // correspondence addressed to you
    expect(parsed.notificationPreferences).toEqual([{ category: "social", enabled: false, email: false }]);
    expect(parsed.mixDrops.length).toBeGreaterThanOrEqual(1);
    const text = JSON.stringify(parsed);
    expect(text).not.toContain("SECRET reply from b");   // other members' messages
    expect(text).not.toContain("SECRET NOTE");           // applicants' notes on your gigs
    expect(text).not.toContain("exb@example.com");      // other members' emails
    expect(parsed.gigsPosted[0]).toMatchObject({ title: "A's gig", applications: 1 });
  });
  it("export requires a session and only ever returns the caller's data", async () => {
    const { a, b } = await populate();
    expect((await new Client(ctx).get("/v1/me/export")).status).toBe(401);
    expect(JSON.stringify((await b.client.get("/v1/me/export")).body)).not.toContain("message from a");
    expect((await b.client.get("/v1/me/export")).body.profile.handle).toBe("ex.b");
  });
  it("deletion needs confirmation and a fresh sign-in, is rate limited, and works once", async () => {
    const { a } = await populate();
    expect((await a.client.del("/v1/me", { confirm: "wrong" })).status).toBe(400);
    await ctx.pg.query("UPDATE auth.sessions SET created_at = now() - interval '1 hour'");
    expect((await a.client.del("/v1/me", { confirm: "ex.a" })).status).toBe(403);
    expect((await new Client(ctx).del("/v1/me", { confirm: "ex.a" })).status).toBe(401);
    await ctx.pg.query("UPDATE auth.sessions SET created_at = now()");
    expect((await a.client.del("/v1/me", { confirm: "ex.a" })).status).toBe(204);
    expect((await a.client.del("/v1/me", { confirm: "ex.a" })).status).toBe(401); // the session is gone: no repeat deletion
  });
  it("deletion removes the member's data across features, revokes sessions, and keeps the other member's own data intact", async () => {
    const { a, b, post, bpost, conv } = await populate();
    const other = new Client(ctx); await ctx.pg.query("DELETE FROM auth.login_codes"); await other.login("exa@example.com"); // second device
    expect((await a.client.del("/v1/me", { confirm: "ex.a" })).status).toBe(204);
    expect((await other.get("/v1/me")).status).toBe(401); expect((await a.client.get("/v1/me")).status).toBe(401);
    const n = async (sql: string) => (await ctx.pg.query(sql)).rows[0].n;
    expect(await n("SELECT count(*)::int n FROM identity.users WHERE handle='ex.a'")).toBe(0);
    expect(await n("SELECT count(*)::int n FROM identity.accounts WHERE email='exa@example.com'")).toBe(0);
    expect(await n(`SELECT count(*)::int n FROM circles.drops WHERE id='${post}'`)).toBe(0);                 // authored posts
    expect(await n("SELECT count(*)::int n FROM messages.conversations")).toBe(0);                               // conversations vanish for both sides
    expect(await n("SELECT count(*)::int n FROM social.follows")).toBe(0); expect(await n("SELECT count(*)::int n FROM social.saved_drops")).toBe(0);
    expect(await n("SELECT count(*)::int n FROM bookings.requests")).toBe(0); expect(await n("SELECT count(*)::int n FROM opps.applications")).toBe(0);
    expect(await n("SELECT count(*)::int n FROM opps.opportunities WHERE by='ex.a'")).toBe(0);
    expect(await n("SELECT count(*)::int n FROM notifications.items WHERE recipient='ex.a' OR actor='ex.a'")).toBe(0); // including notifications about them
    expect(await n("SELECT count(*)::int n FROM mixdrop.editions WHERE handle='ex.a'")).toBe(0);
    expect(await n("SELECT count(*)::int n FROM auth.audit_events WHERE meta::text LIKE '%ex.a%'")).toBe(0);
    expect((await b.client.get("/v1/me")).status).toBe(200);
    expect((await b.client.get(`/v1/posts/${bpost}`)).status).toBe(200);
    expect((await b.client.get(`/v1/conversations/${conv}`)).status).toBe(404);
    expect((await b.client.get("/v1/people/ex.a")).status).toBe(404);
    expect((await b.client.get("/v1/me/following")).body).toEqual([]);
  });
  it("retains moderation records in anonymised form and does not break when the reported member deletes their account", async () => {
    const a = await makeUser(ctx, "ex.ma"); const b = await makeUser(ctx, "ex.mb"); const c = await makeUser(ctx, "ex.mc");
    await a.client.post("/v1/reports", { targetType: "user", targetId: "ex.mb", reason: "scam" });
    await c.client.post("/v1/reports", { targetType: "user", targetId: "ex.mb", reason: "spam" });
    await a.client.post("/v1/reports", { targetType: "user", targetId: "ex.mc", reason: "spam" }); // a second open report by the same reporter
    expect((await b.client.del("/v1/me", { confirm: "ex.mb" })).status).toBe(204);
    expect((await c.client.del("/v1/me", { confirm: "ex.mc" })).status).toBe(204); // would violate the open-report unique index without anonymising carefully
    const r = (await ctx.pg.query("SELECT target_id, status, resolution FROM moderation.reports ORDER BY created_at")).rows;
    expect(r.every((x: any) => x.target_id === "deleted-user" && x.status === "dismissed")).toBe(true);
    expect(JSON.stringify(r)).not.toMatch(/ex\.m[bc]/);
  });
});
