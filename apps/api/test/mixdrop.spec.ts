import { MixDrops, weekStartWAT } from "../src/jobs/mixdrop.service";
import { JobRunner } from "../src/jobs/runner.service";
import { Notifier } from "../src/notifier.service";
import { boot, Client, makeUser, reset, Ctx } from "./helpers";

describe("Mix Drop schedule (Friday 18:00 WAT)", () => {
  const w = (iso: string) => weekStartWAT(new Date(iso));
  it("maps instants to the most recent release date in WAT", () => {
    expect(w("2026-10-23T17:00:00Z")).toBe("2026-10-23");      // Fri 18:00 WAT exactly: this week's release
    expect(w("2026-10-23T16:59:59Z")).toBe("2026-10-16");      // one second before: still last week's
    expect(w("2026-10-25T12:00:00Z")).toBe("2026-10-23");      // Sunday
    expect(w("2026-10-29T23:30:00Z")).toBe("2026-10-23");      // Thursday night (Fri 00:30 WAT is still before 18:00 Fri)
    expect(w("2026-10-30T16:59:00Z")).toBe("2026-10-23");
    expect(w("2026-10-30T17:00:00Z")).toBe("2026-10-30");
  });
  it("uses WAT, not UTC, around midnight and across month/year boundaries", () => {
    expect(w("2026-10-23T23:30:00Z")).toBe("2026-10-23");      // already Sat 00:30 WAT
    expect(w("2027-01-01T10:00:00Z")).toBe("2026-12-25");
    expect(w("2026-11-01T00:00:00Z")).toBe("2026-10-30");
  });
});

describe("Mix Drop generation and delivery", () => {
  let ctx: Ctx; let mx: MixDrops;
  beforeAll(async () => { ctx = await boot(); mx = ctx.app.get(MixDrops); });
  afterAll(() => ctx.close());
  beforeEach(() => reset(ctx.pg));
  const FRI = new Date("2026-10-23T17:30:00Z"); const WEEK = "2026-10-23";
  const editions = async (h?: string) => (await ctx.pg.query(`SELECT * FROM mixdrop.editions ${h ? "WHERE handle=$1" : ""}`, h ? [h] : [])).rows;
  const notes = async (h: string) => (await ctx.pg.query("SELECT * FROM notifications.items WHERE recipient=$1 AND category='mixdrop'", [h])).rows;

  it("builds a personalised drop with a person, tracks from joined Circles, a Circle invite and a reason for every item", async () => {
    const u = await makeUser(ctx, "mx.a"); await makeUser(ctx, "mx.b");
    await u.client.put("/v1/circles/lagos-alte/membership");
    await ctx.pg.query("DELETE FROM mixdrop.editions");
    const r = await mx.generateDue(FRI, "mx.a"); expect(r).toEqual({ week: WEEK, created: 1 });
    const v = await mx.view("mx.a", WEEK);
    expect(v!.personalised).toBe(true);
    const types = v!.items.map((i: any) => i.type); expect(types).toContain("track"); expect(types).toContain("person");
    for (const i of v!.items) expect(i.reason.length).toBeGreaterThan(3);
    const track = v!.items.find((i: any) => i.type === "track"); expect(track.reason).toMatch(/Circle you're in|Popular in/);
    expect(JSON.stringify(v)).not.toContain("@example.com");
  });
  it("is idempotent: running generation and delivery repeatedly creates one edition and one notification", async () => {
    await makeUser(ctx, "mx.i"); await ctx.pg.query("DELETE FROM mixdrop.editions");
    for (let i = 0; i < 3; i++) { await mx.generateDue(FRI); await mx.deliverPending(); }
    expect(await editions("mx.i")).toHaveLength(1); expect(await notes("mx.i")).toHaveLength(1);
    const runner = ctx.app.get(JobRunner); await runner.tick(FRI); await runner.tick(FRI);
    expect(await editions("mx.i")).toHaveLength(1); expect(await notes("mx.i")).toHaveLength(1);
  });
  it("keeps history: a new week adds a second edition, and members see only their own", async () => {
    const a = await makeUser(ctx, "mx.h1"); const b = await makeUser(ctx, "mx.h2"); await ctx.pg.query("DELETE FROM mixdrop.editions");
    await mx.generateDue(new Date("2026-10-16T18:00:00Z")); await mx.generateDue(FRI);
    expect((await a.client.get("/v1/me/mixdrops")).body.map((e: any) => e.weekStart)).toEqual([WEEK, "2026-10-16"]);
    expect((await a.client.get("/v1/me/mixdrops/latest")).body.weekStart).toBe(WEEK);
    expect((await a.client.get("/v1/me/mixdrops/2026-10-16")).status).toBe(200);
    expect((await a.client.get("/v1/me/mixdrops/2026-01-02")).status).toBe(404);
    expect((await a.client.get("/v1/me/mixdrops/bad")).status).toBe(400);
    expect((await new Client(ctx).get("/v1/me/mixdrops/latest")).status).toBe(401);
    expect((await b.client.get(`/v1/me/mixdrops/${WEEK}`)).body.items.every((i: any) => i.type !== "person" || i.person.handle !== "mx.h2")).toBe(true);
  });
  it("falls back to a clearly starter collection when there is no community data, instead of inventing content", async () => {
    await makeUser(ctx, "mx.f"); await ctx.pg.query("DELETE FROM mixdrop.editions");
    const lone = await boot({ demoData: false }); // production-like: no demo people or posts are visible, so there is nothing community-based to recommend
    try {
      const m2 = lone.app.get(MixDrops); await m2.generateDue(FRI, "mx.f");
      const v = await m2.view("mx.f", WEEK);
      expect(v!.personalised).toBe(false); expect(v!.items.some((i: any) => i.type === "artist")).toBe(true);
      expect(v!.items.every((i: any) => i.type !== "track" && i.type !== "person")).toBe(true);
    } finally { await lone.close(); }
  });
  it("drops items that became unavailable or hidden (blocked, deleted, left Circle) when viewed", async () => {
    const a = await makeUser(ctx, "mx.v1"); const b = await makeUser(ctx, "mx.v2");
    await a.client.put("/v1/circles/afro-rnb-room/membership"); await b.client.put("/v1/circles/afro-rnb-room/membership");
    const pid = (await b.client.post("/v1/circles/afro-rnb-room/posts", { kind: "track", title: "Gone Soon", artist: "X", note: "n" })).body.id;
    await ctx.pg.query("DELETE FROM mixdrop.editions"); await mx.generateDue(FRI, "mx.v1");
    expect(JSON.stringify(await mx.view("mx.v1", WEEK))).toContain("Gone Soon");
    await b.client.del(`/v1/posts/${pid}`);
    expect(JSON.stringify(await mx.view("mx.v1", WEEK))).not.toContain("Gone Soon");
    await a.client.put("/v1/people/mx.v2/block");
    expect((await mx.view("mx.v1", WEEK))!.items.some((i: any) => i.type === "person" && i.handle === "mx.v2")).toBe(false);
  });
  it("retries delivery after a simulated failure without regenerating or duplicating", async () => {
    await makeUser(ctx, "mx.r"); await ctx.pg.query("DELETE FROM mixdrop.editions");
    await mx.generateDue(FRI);
    const notifier = ctx.app.get(Notifier); const spy = jest.spyOn(notifier, "notify").mockRejectedValueOnce(new Error("temporary outage"));
    expect(await mx.deliverPending()).toEqual({ delivered: 0, failed: 1 });
    expect((await editions("mx.r"))[0]).toMatchObject({ delivered_at: null, delivery_attempts: 1, last_error: "temporary outage" });
    spy.mockRestore();
    expect(await mx.deliverPending()).toEqual({ delivered: 1, failed: 0 });
    expect(await mx.deliverPending()).toEqual({ delivered: 0, failed: 0 });
    expect((await editions("mx.r"))).toHaveLength(1); expect(await notes("mx.r")).toHaveLength(1);
    expect((await editions("mx.r"))[0]).toMatchObject({ last_error: null, delivery_attempts: 2 });
  });
  it("gives up delivering after the maximum attempts rather than looping forever", async () => {
    await makeUser(ctx, "mx.g"); await ctx.pg.query("DELETE FROM mixdrop.editions"); await mx.generateDue(FRI);
    const spy = jest.spyOn(ctx.app.get(Notifier), "notify").mockRejectedValue(new Error("down"));
    for (let i = 0; i < 8; i++) await mx.deliverPending();
    spy.mockRestore();
    expect((await editions("mx.g"))[0].delivery_attempts).toBe(6);
  });
  it("skips suspended members and members with no Soundprint", async () => {
    await makeUser(ctx, "mx.s"); await ctx.pg.query("UPDATE identity.users SET status='suspended' WHERE handle='mx.s'");
    const c = new Client(ctx); await c.login("noprint@example.com"); await c.post("/v1/me/profile", { handle: "mx.np", name: "NP", city: "lagos", roles: ["fan"], bio: "" });
    await ctx.pg.query("DELETE FROM mixdrop.editions");
    expect((await mx.generateDue(FRI)).created).toBe(0);
  });
  it("saving a first Soundprint creates the first edition immediately, already marked as seen (no notification)", async () => {
    await makeUser(ctx, "mx.first");
    const e = await editions("mx.first"); expect(e).toHaveLength(1); expect(e[0].delivered_at).not.toBeNull(); expect(await notes("mx.first")).toHaveLength(0);
  });
  it("only one worker runs a tick at a time (advisory lock)", async () => {
    const c = await ctx.pg.connect(); try {
      await c.query("SELECT pg_advisory_lock(727001)");
      expect(await ctx.app.get(JobRunner).tick(FRI)).toEqual({ skipped: "another worker holds the lock" });
    } finally { await c.query("SELECT pg_advisory_unlock(727001)"); c.release(); }
  });
});
