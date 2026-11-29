import { boot, Client, makeUser, reset, Ctx } from "./helpers";
const FUTURE = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
const body = (handle: string, extra: object = {}) => ({ handle, date: FUTURE, budget: 100000, message: "Warm-up set, 300 cap.", ...extra });

describe("booking inquiries", () => {
  let ctx: Ctx;
  beforeAll(async () => { ctx = await boot(); });
  afterAll(() => ctx.close());
  beforeEach(() => reset(ctx.pg));

  it("an authenticated user can submit; the recipient sees it; the sender sees it as sent", async () => {
    const dj = await makeUser(ctx, "bk.dj"); const promoter = await makeUser(ctx, "bk.promo", { roles: ["promoter"] });
    const r = await promoter.client.post("/v1/booking-requests", body("bk.dj"));
    expect(r.status).toBe(201);
    const inbox = (await dj.client.get("/v1/booking-requests?box=received")).body;
    expect(inbox).toHaveLength(1); expect(inbox[0]).toMatchObject({ status: "pending", budget: 100000, requester: { handle: "bk.promo" } });
    expect((await promoter.client.get("/v1/booking-requests?box=sent")).body[0].recipient.handle).toBe("bk.dj");
    expect((await promoter.client.get("/v1/booking-requests?box=received")).body).toEqual([]);
  });
  it("persists across sign-ins", async () => {
    const dj = await makeUser(ctx, "bk.dj2"); const p = await makeUser(ctx, "bk.p2");
    await p.client.post("/v1/booking-requests", body("bk.dj2"));
    await ctx.pg.query("DELETE FROM auth.login_codes"); const again = new Client(ctx); await again.login(p.email);
    expect((await again.get("/v1/booking-requests?box=sent")).body).toHaveLength(1);
  });
  it("validates input: self-booking, past/invalid dates, budget, message, unknown or unavailable targets", async () => {
    const dj = await makeUser(ctx, "bk.dj3"); const off = await makeUser(ctx, "bk.off", { available: false }); const p = await makeUser(ctx, "bk.p3");
    expect((await dj.client.post("/v1/booking-requests", body("bk.dj3"))).status).toBe(400);
    expect((await p.client.post("/v1/booking-requests", body("bk.dj3", { date: "2001-01-01" }))).status).toBe(400);
    expect((await p.client.post("/v1/booking-requests", body("bk.dj3", { date: "2031-02-30" }))).status).toBe(400);
    expect((await p.client.post("/v1/booking-requests", body("bk.dj3", { date: "2300-01-01" }))).status).toBe(400);
    expect((await p.client.post("/v1/booking-requests", body("bk.dj3", { budget: -1 }))).status).toBe(400);
    expect((await p.client.post("/v1/booking-requests", body("bk.dj3", { message: "" }))).status).toBe(400);
    expect((await p.client.post("/v1/booking-requests", body("bk.dj3", { from: "spoof" }))).status).toBe(400); // identity is never client-supplied
    expect((await p.client.post("/v1/booking-requests", body("ghost.user"))).status).toBe(404);
    expect((await p.client.post("/v1/booking-requests", body("bk.off"))).status).toBe(409);
  });
  it("allows only one pending request per pair; a decided one frees the slot", async () => {
    const dj = await makeUser(ctx, "bk.dj4"); const p = await makeUser(ctx, "bk.p4");
    const first = await p.client.post("/v1/booking-requests", body("bk.dj4"));
    expect((await p.client.post("/v1/booking-requests", body("bk.dj4"))).status).toBe(409);
    await dj.client.post(`/v1/booking-requests/${first.body.id}/respond`, { action: "decline" });
    expect((await p.client.post("/v1/booking-requests", body("bk.dj4"))).status).toBe(201);
  });
  it("only the recipient can accept/decline; status moves once; others get 404", async () => {
    const dj = await makeUser(ctx, "bk.dj5"); const p = await makeUser(ctx, "bk.p5"); const stranger = await makeUser(ctx, "bk.str");
    const id = (await p.client.post("/v1/booking-requests", body("bk.dj5"))).body.id;
    expect((await p.client.post(`/v1/booking-requests/${id}/respond`, { action: "accept" })).status).toBe(404); // the requester cannot approve their own request
    expect((await stranger.client.post(`/v1/booking-requests/${id}/respond`, { action: "accept" })).status).toBe(404);
    expect((await new Client(ctx).post(`/v1/booking-requests/${id}/respond`, { action: "accept" })).status).toBe(401);
    expect((await dj.client.post(`/v1/booking-requests/${id}/respond`, { action: "teleport" })).status).toBe(400);
    expect((await dj.client.post(`/v1/booking-requests/${id}/respond`, { action: "accept", note: "Let's do it" })).status).toBe(200);
    expect((await dj.client.post(`/v1/booking-requests/${id}/respond`, { action: "decline" })).status).toBe(409); // already decided
    expect((await p.client.get("/v1/booking-requests?box=sent")).body[0]).toMatchObject({ status: "accepted", responseNote: "Let's do it" });
  });
  it("only the requester can cancel, and only while pending", async () => {
    const dj = await makeUser(ctx, "bk.dj6"); const p = await makeUser(ctx, "bk.p6"); const other = await makeUser(ctx, "bk.oth");
    const id = (await p.client.post("/v1/booking-requests", body("bk.dj6"))).body.id;
    expect((await dj.client.post(`/v1/booking-requests/${id}/cancel`)).status).toBe(404);
    expect((await other.client.post(`/v1/booking-requests/${id}/cancel`)).status).toBe(404);
    expect((await p.client.post(`/v1/booking-requests/${id}/cancel`)).status).toBe(200);
    expect((await p.client.post(`/v1/booking-requests/${id}/cancel`)).status).toBe(409);
  });
  it("lists are private: third parties never see someone else's requests", async () => {
    const dj = await makeUser(ctx, "bk.dj7"); const p = await makeUser(ctx, "bk.p7"); const spy = await makeUser(ctx, "bk.spy");
    await p.client.post("/v1/booking-requests", body("bk.dj7"));
    expect((await spy.client.get("/v1/booking-requests?box=received")).body).toEqual([]);
    expect((await spy.client.get("/v1/booking-requests?box=sent")).body).toEqual([]);
    expect((await spy.client.get("/v1/booking-requests?box=all")).status).toBe(400);
  });
  it("rate-limits abusive senders per account (10/day)", async () => {
    const p = await makeUser(ctx, "bk.flood"); let last = 0;
    for (let i = 0; i < 11; i++) { const dj = `bk.t${i}`; await makeUser(ctx, dj); last = (await p.client.post("/v1/booking-requests", body(dj))).status; }
    expect(last).toBe(429);
  });
  it("blocked users cannot book each other (and the target looks nonexistent)", async () => {
    const dj = await makeUser(ctx, "bk.djb"); const p = await makeUser(ctx, "bk.pb");
    await dj.client.put("/v1/people/bk.pb/block");
    expect((await p.client.post("/v1/booking-requests", body("bk.djb"))).status).toBe(404);
    expect((await dj.client.post("/v1/booking-requests", body("bk.pb"))).status).toBe(404);
  });
});
