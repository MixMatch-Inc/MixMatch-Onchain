import { boot, Client, makeUser, reset, Ctx } from "./helpers";
const DATE = new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10);

describe("blocking", () => {
  let ctx: Ctx;
  beforeAll(async () => { ctx = await boot(); });
  afterAll(() => ctx.close());
  beforeEach(() => reset(ctx.pg));

  it("hides each party from the other everywhere (profile, lists, Discover, Circles) and undoes cleanly", async () => {
    const a = await makeUser(ctx, "blk.a"); const b = await makeUser(ctx, "blk.b");
    await a.client.put("/v1/circles/lagos-alte/membership"); await b.client.put("/v1/circles/lagos-alte/membership");
    expect((await a.client.put("/v1/people/blk.b/block")).status).toBe(204);
    for (const [x, y] of [[a, "blk.b"], [b, "blk.a"]] as const) {
      expect((await x.client.get(`/v1/people/${y}`)).status).toBe(404);
      expect((await x.client.get("/v1/people")).body.map((p: any) => p.handle)).not.toContain(y);
      expect((await x.client.get("/v1/discover")).body.map((r: any) => r.person.handle)).not.toContain(y);
      expect((await x.client.get("/v1/circles/lagos-alte")).body.members.map((p: any) => p.handle)).not.toContain(y);
      expect((await x.client.put(`/v1/people/${y}/follow`)).status).toBe(404);
    }
    expect((await a.client.get("/v1/me/blocks")).body.map((x: any) => x.handle)).toEqual(["blk.b"]);
    expect((await new Client(ctx).get("/v1/people/blk.b")).status).toBe(200); // strangers are unaffected
    await a.client.del("/v1/people/blk.b/block");
    expect((await b.client.get("/v1/people/blk.a")).status).toBe(200);
  });
  it("removes follows both ways and cancels pending bookings and applications between the pair", async () => {
    const dj = await makeUser(ctx, "blk.dj", { roles: ["dj"] }); const pr = await makeUser(ctx, "blk.pr", { roles: ["promoter"] });
    await dj.client.put("/v1/people/blk.pr/follow"); await pr.client.put("/v1/people/blk.dj/follow");
    await pr.client.post("/v1/booking-requests", { handle: "blk.dj", date: DATE, budget: 1000, message: "hi" });
    const gid = (await pr.client.post("/v1/opportunities", { kind: "DJ set", title: "Block test gig", city: "lagos", eventDate: DATE, feeMin: 1, feeMax: 2, wants: ["dj"], blurb: "" })).body.id;
    await dj.client.post(`/v1/opportunities/${gid}/applications`, { note: "x" });
    await dj.client.put("/v1/people/blk.pr/block");
    expect((await ctx.pg.query("SELECT count(*)::int n FROM social.follows")).rows[0].n).toBe(0);
    expect((await ctx.pg.query("SELECT status FROM bookings.requests")).rows[0].status).toBe("cancelled");
    expect((await ctx.pg.query("SELECT status FROM opps.applications")).rows[0].status).toBe("declined");
  });
  it("blocked users cannot apply to the blocker's gigs", async () => {
    const pr = await makeUser(ctx, "blk.pr2", { roles: ["promoter"] }); const dj = await makeUser(ctx, "blk.dj2", { roles: ["dj"] });
    const gid = (await pr.client.post("/v1/opportunities", { kind: "DJ set", title: "Blocked gig", city: "lagos", eventDate: DATE, feeMin: 1, feeMax: 2, wants: ["dj"], blurb: "" })).body.id;
    await pr.client.put("/v1/people/blk.dj2/block");
    expect((await dj.client.post(`/v1/opportunities/${gid}/applications`, { note: "x" })).status).toBe(404);
    expect((await dj.client.get("/v1/opportunities")).body.find((g: any) => g.id === gid)).toBeUndefined();
  });
  it("cannot block yourself or unknown users", async () => {
    const a = await makeUser(ctx, "blk.self");
    expect((await a.client.put("/v1/people/blk.self/block")).status).toBe(400);
    expect((await a.client.put("/v1/people/ghost.x/block")).status).toBe(404);
  });
});

describe("reports and staff moderation", () => {
  let ctx: Ctx;
  beforeAll(async () => { ctx = await boot(); });
  afterAll(() => ctx.close());
  beforeEach(() => reset(ctx.pg));
  const staff = async () => { const s = await makeUser(ctx, "staff.one"); await ctx.pg.query("UPDATE identity.accounts SET is_staff = true WHERE email = $1", [s.email]); await ctx.pg.query("DELETE FROM auth.login_codes"); const c = new Client(ctx); await c.login(s.email); return c; };

  it("files reports with validation, dedupes open ones, and refuses self/unknown targets", async () => {
    const a = await makeUser(ctx, "rep.a"); await makeUser(ctx, "rep.b");
    const r = { targetType: "user", targetId: "rep.b", reason: "spam", details: "sends the same message to everyone" };
    expect((await new Client(ctx).post("/v1/reports", r)).status).toBe(401);
    expect((await a.client.post("/v1/reports", { ...r, reason: "because" })).status).toBe(400);
    expect((await a.client.post("/v1/reports", { ...r, targetId: "rep.a" })).status).toBe(400);
    expect((await a.client.post("/v1/reports", { ...r, targetId: "ghost" })).status).toBe(404);
    expect((await a.client.post("/v1/reports", r)).status).toBe(201);
    expect((await a.client.post("/v1/reports", r)).status).toBe(409);
  });
  it("booking reports are limited to the two participants", async () => {
    const dj = await makeUser(ctx, "rep.dj"); const p = await makeUser(ctx, "rep.p"); const out = await makeUser(ctx, "rep.out");
    const id = (await p.client.post("/v1/booking-requests", { handle: "rep.dj", date: DATE, budget: 1, message: "abusive" })).body.id;
    expect((await out.client.post("/v1/reports", { targetType: "booking", targetId: id, reason: "harassment" })).status).toBe(404);
    expect((await dj.client.post("/v1/reports", { targetType: "booking", targetId: id, reason: "harassment" })).status).toBe(201);
  });
  it("the moderation queue is staff-only", async () => {
    const a = await makeUser(ctx, "rep.notstaff");
    expect((await new Client(ctx).get("/v1/admin/reports")).status).toBe(401);
    expect((await a.client.get("/v1/admin/reports")).status).toBe(403);
    expect((await a.client.post("/v1/admin/reports/00000000-0000-0000-0000-000000000000/resolve", { action: "dismiss", reason: "No violation found" })).status).toBe(403);
    await ctx.pg.query("UPDATE identity.accounts SET is_staff = true"); // staff flag is read per request, so no stale privilege either way
    expect((await a.client.get("/v1/admin/reports")).status).toBe(200);
  });
  it("staff can suspend a reported user: they vanish, lose write access, and their gigs close; reinstating restores", async () => {
    const bad = await makeUser(ctx, "rep.bad", { roles: ["promoter"] }); const rep = await makeUser(ctx, "rep.good"); const s = await staff();
    const gid = (await bad.client.post("/v1/opportunities", { kind: "DJ set", title: "Suspicious gig", city: "lagos", eventDate: DATE, feeMin: 1, feeMax: 2, wants: ["dj"], blurb: "" })).body.id;
    await rep.client.post("/v1/reports", { targetType: "user", targetId: "rep.bad", reason: "scam" });
    const q = (await s.get("/v1/admin/reports")).body; expect(q).toHaveLength(1); expect(q[0].target.handle).toBe("rep.bad");
    expect((await s.post(`/v1/admin/reports/${q[0].id}/resolve`, { action: "suspend_user", reason: "Scam gig confirmed" })).status).toBe(200);
    expect((await new Client(ctx).get("/v1/people/rep.bad")).status).toBe(404);
    expect((await new Client(ctx).get("/v1/people")).body.map((p: any) => p.handle)).not.toContain("rep.bad");
    expect((await new Client(ctx).get("/v1/opportunities")).body.find((g: any) => g.id === gid)).toBeUndefined();
    expect((await bad.client.post("/v1/opportunities", { kind: "DJ set", title: "Another gig", city: "lagos", eventDate: DATE, feeMin: 1, feeMax: 2, wants: ["dj"], blurb: "" })).status).toBe(403);
    expect((await bad.client.put("/v1/people/rep.good/follow")).status).toBe(403);
    expect((await s.get("/v1/admin/reports")).body).toHaveLength(0);
    expect((await s.get("/v1/admin/reports?status=actioned")).body).toHaveLength(1);
    await rep.client.post("/v1/reports", { targetType: "user", targetId: "rep.bad", reason: "spam" }); // reinstate path
    const q2 = (await s.get("/v1/admin/reports")).body;
    expect((await s.post(`/v1/admin/reports/${q2[0].id}/resolve`, { action: "reinstate_user", reason: "Reviewed, restoring access" })).status).toBe(200);
    expect((await new Client(ctx).get("/v1/people/rep.bad")).status).toBe(200);
  });
  it("dismissal leaves the target untouched; a closed gig action works only on gig reports", async () => {
    const poster = await makeUser(ctx, "rep.pg", { roles: ["promoter"] }); const rep = await makeUser(ctx, "rep.rr"); const s = await staff();
    const gid = (await poster.client.post("/v1/opportunities", { kind: "DJ set", title: "Questionable gig", city: "lagos", eventDate: DATE, feeMin: 1, feeMax: 2, wants: ["dj"], blurb: "" })).body.id;
    await rep.client.post("/v1/reports", { targetType: "gig", targetId: gid, reason: "scam" });
    const id = (await s.get("/v1/admin/reports")).body[0].id;
    expect((await s.post(`/v1/admin/reports/${id}/resolve`, { action: "close_gig", reason: "Misleading listing" })).status).toBe(200);
    expect((await new Client(ctx).get("/v1/opportunities")).body.find((g: any) => g.id === gid)).toBeUndefined();
    expect((await new Client(ctx).get("/v1/people/rep.pg")).status).toBe(200);
    await rep.client.post("/v1/reports", { targetType: "user", targetId: "rep.pg", reason: "other" });
    const id2 = (await s.get("/v1/admin/reports")).body[0].id;
    expect((await s.post(`/v1/admin/reports/${id2}/resolve`, { action: "close_gig", reason: "Misleading listing" })).status).toBe(400);
    expect((await s.post(`/v1/admin/reports/${id2}/resolve`, { action: "dismiss", reason: "No violation found" })).status).toBe(200);
    expect((await s.post(`/v1/admin/reports/${id2}/resolve`, { action: "dismiss", reason: "No violation found" })).status).toBe(404); // already resolved
  });
  it("records moderation actions in the audit log", async () => {
    const a = await makeUser(ctx, "rep.au"); await makeUser(ctx, "rep.tg"); const s = await staff();
    await a.client.post("/v1/reports", { targetType: "user", targetId: "rep.tg", reason: "spam" });
    await s.post(`/v1/admin/reports/${(await s.get("/v1/admin/reports")).body[0].id}/resolve`, { action: "dismiss", reason: "No violation found" });
    expect((await ctx.pg.query("SELECT count(*)::int n FROM auth.audit_events WHERE type='moderation_action'")).rows[0].n).toBe(1);
  });
});

describe("demo data separation", () => {
  it("serves fictional people and gigs only when demo data is enabled; real users are always served", async () => {
    const on = await boot({ demoData: true }); const off = await boot({ demoData: false });
    try {
      await reset(on.pg);
      await makeUser(on, "real.person");
      const onList = (await new Client(on).get("/v1/people")).body; const offList = (await new Client(off).get("/v1/people")).body;
      expect(onList.some((p: any) => p.demo)).toBe(true);
      expect(offList.map((p: any) => p.handle)).toEqual(["real.person"]); expect(offList.some((p: any) => p.demo)).toBe(false);
      expect((await new Client(off).get("/v1/people/dele.beats")).status).toBe(404);
      expect((await new Client(off).get("/v1/opportunities")).body).toEqual([]);
      expect((await new Client(off).get("/v1/drops")).body).toEqual([]);
      const circ = (await new Client(off).get("/v1/circles/lagos-alte")).body;
      expect(circ.circle.members).toBe(0); expect(circ.circle.next).toBeUndefined(); expect(circ.circle.lead).toBeUndefined();
      expect((await new Client(on).get("/v1/circles/lagos-alte")).body.circle.members).toBeGreaterThan(1000);
      expect((await new Client(on).get("/v1/opportunities")).body.every((g: any) => g.demo === true)).toBe(true); // demo content is always labelled
      expect((await new Client(on).get("/v1/drops")).body.every((d: any) => d.demo === true)).toBe(true);
    } finally { await on.close(); await off.close(); }
  });
});
