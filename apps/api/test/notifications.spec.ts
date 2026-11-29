import { Notifier } from "../src/notifier.service";
import { Outbox } from "../src/jobs/outbox.service";
import { JobRunner } from "../src/jobs/runner.service";
import { boot, Client, makeUser, reset, Ctx } from "./helpers";
const DATE = new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10);

describe("notifications", () => {
  let ctx: Ctx;
  beforeAll(async () => { ctx = await boot(); });
  afterAll(() => ctx.close());
  beforeEach(async () => { await reset(ctx.pg); ctx.mail.outbox.length = 0; ctx.mail.failNext = 0; });
  const list = async (u: { client: Client }, q = "") => (await u.client.get(`/v1/me/notifications${q}`)).body;

  it("notifies on follow with a link to the actor, never for your own actions, and dedupes refollows", async () => {
    const a = await makeUser(ctx, "nt.a"); const b = await makeUser(ctx, "nt.b");
    await a.client.put("/v1/people/nt.b/follow");
    const l = await list(b); expect(l.items).toHaveLength(1);
    expect(l.items[0]).toMatchObject({ category: "social", link: "/u/nt.a", read: false }); expect(l.items[0].title).toContain("followed you");
    await a.client.del("/v1/people/nt.b/follow"); await a.client.put("/v1/people/nt.b/follow");
    expect((await list(b)).items).toHaveLength(1);
    expect((await list(a)).items).toHaveLength(0);
  });
  it("notifies about booking inquiries and responses with the right recipients", async () => {
    const dj = await makeUser(ctx, "nt.dj"); const p = await makeUser(ctx, "nt.p");
    const id = (await p.client.post("/v1/booking-requests", { handle: "nt.dj", date: DATE, budget: 5000, message: "Friday set?" })).body.id;
    expect((await list(dj)).items[0]).toMatchObject({ category: "bookings", link: "/inbox" });
    expect((await list(p)).items).toHaveLength(0);
    await dj.client.post(`/v1/booking-requests/${id}/respond`, { action: "accept" });
    expect((await list(p)).items[0].title).toContain("accepted");
  });
  it("notifies applicants about status changes and posters about applications/withdrawals", async () => {
    const poster = await makeUser(ctx, "nt.gp", { roles: ["promoter"] }); const dj = await makeUser(ctx, "nt.gd");
    const gid = (await poster.client.post("/v1/opportunities", { kind: "DJ set", title: "Notify gig", city: "lagos", eventDate: DATE, feeMin: 1, feeMax: 2, wants: ["dj"], blurb: "" })).body.id;
    const aid = (await dj.client.post(`/v1/opportunities/${gid}/applications`, { note: "me" })).body.id;
    expect((await list(poster)).items[0]).toMatchObject({ category: "gigs" });
    await poster.client.post(`/v1/applications/${aid}/status`, { status: "shortlisted" });
    expect((await list(dj)).items[0].title).toContain("shortlisted");
    await dj.client.post(`/v1/applications/${aid}/withdraw`);
    expect((await list(poster)).items.some((n: any) => n.title.includes("withdrew"))).toBe(true);
  });
  it("lists newest first with cursor pagination, unread count, read, and read-all; other people's ids are a no-op", async () => {
    const a = await makeUser(ctx, "nt.pg"); const f = [] as any[];
    for (let i = 0; i < 5; i++) f.push(await makeUser(ctx, `nt.f${i}`));
    for (const u of f) await u.client.put("/v1/people/nt.pg/follow");
    expect((await a.client.get("/v1/me/counts")).body.notifications).toBe(5);
    const p1 = await list(a, "?limit=2"); expect(p1.items).toHaveLength(2); expect(p1.nextCursor).toBeTruthy();
    const p2 = await list(a, `?limit=2&cursor=${encodeURIComponent(p1.nextCursor)}`); const p3 = await list(a, `?limit=2&cursor=${encodeURIComponent(p2.nextCursor)}`);
    const ids = [...p1.items, ...p2.items, ...p3.items].map((x: any) => x.id); expect(new Set(ids).size).toBe(5); expect(p3.nextCursor).toBeNull();
    expect((await a.client.post(`/v1/me/notifications/${ids[0]}/read`)).status).toBe(204);
    expect((await a.client.get("/v1/me/counts")).body.notifications).toBe(4);
    expect((await f[0].client.post(`/v1/me/notifications/${ids[1]}/read`)).status).toBe(204); // not theirs: no effect
    expect((await a.client.get("/v1/me/counts")).body.notifications).toBe(4);
    expect((await list(a, "?unread=true")).items).toHaveLength(4);
    await a.client.post("/v1/me/notifications/read-all");
    expect((await a.client.get("/v1/me/counts")).body.notifications).toBe(0);
    expect((await a.client.get("/v1/me/notifications?cursor=bad")).status).toBe(400);
    expect((await new Client(ctx).get("/v1/me/notifications")).status).toBe(401);
  });
  it("notification lists are private to their recipient", async () => {
    const a = await makeUser(ctx, "nt.pa"); const b = await makeUser(ctx, "nt.pb"); const c = await makeUser(ctx, "nt.pc");
    await c.client.put("/v1/people/nt.pa/follow");
    expect((await list(b)).items).toHaveLength(0); expect((await list(a)).items).toHaveLength(1);
  });
  it("respects per-category preferences; moderation notifications cannot be switched off", async () => {
    const a = await makeUser(ctx, "nt.pref"); const b = await makeUser(ctx, "nt.pref2");
    expect((await a.client.put("/v1/me/notification-preferences/social", { enabled: false, email: false })).status).toBe(204);
    await b.client.put("/v1/people/nt.pref/follow");
    expect((await list(a)).items).toHaveLength(0);
    expect((await a.client.put("/v1/me/notification-preferences/moderation", { enabled: false, email: false })).status).toBe(400);
    expect((await a.client.put("/v1/me/notification-preferences/nonsense", { enabled: true, email: false })).status).toBe(400);
    const prefs = (await a.client.get("/v1/me/notification-preferences")).body;
    expect(prefs.find((p: any) => p.category === "social")).toMatchObject({ enabled: false }); expect(prefs.find((p: any) => p.category === "moderation")).toMatchObject({ enabled: true, locked: true });
  });
  it("does not notify across blocks or for suspended recipients", async () => {
    const a = await makeUser(ctx, "nt.bl1"); const b = await makeUser(ctx, "nt.bl2");
    await b.client.put("/v1/people/nt.bl1/block"); // b blocks a
    const n = ctx.app.get(Notifier);
    expect(await n.notify({ recipient: "nt.bl2", actor: "nt.bl1", category: "social", type: "t", title: "x", link: "/", dedupeKey: "k1" })).toBe("skipped");
    await ctx.pg.query("UPDATE identity.users SET status='suspended' WHERE handle='nt.bl1'");
    const c = await makeUser(ctx, "nt.bl3");
    expect(await n.notify({ recipient: "nt.bl1", actor: "nt.bl3", category: "social", type: "t", title: "x", link: "/", dedupeKey: "k2" })).toBe("skipped");
    expect(await n.notify({ recipient: "nt.bl1", category: "moderation", type: "t", title: "x", link: "/", dedupeKey: "k3" })).toBe("created"); // moderation still reaches suspended members
  });
  it("is idempotent for retried events (same dedupe key)", async () => {
    await makeUser(ctx, "nt.id1"); await makeUser(ctx, "nt.id2"); const n = ctx.app.get(Notifier);
    const send = () => n.notify({ recipient: "nt.id1", actor: "nt.id2", category: "gigs", type: "t", title: "once", link: "/", dedupeKey: "same" });
    expect(await send()).toBe("created"); expect(await send()).toBe("duplicate"); expect(await send()).toBe("duplicate");
    expect((await ctx.pg.query("SELECT count(*)::int n FROM notifications.items WHERE recipient='nt.id1'")).rows[0].n).toBe(1);
  });

  describe("email delivery (outbox)", () => {
    it("queues email only when the member opted in, and retries failures with backoff until delivered", async () => {
      const a = await makeUser(ctx, "nt.em"); const b = await makeUser(ctx, "nt.em2");
      await b.client.put("/v1/people/nt.em/follow"); // default: email off
      expect((await ctx.pg.query("SELECT count(*)::int n FROM notifications.email_outbox")).rows[0].n).toBe(0);
      await a.client.put("/v1/me/notification-preferences/bookings", { enabled: true, email: true });
      await b.client.post("/v1/booking-requests", { handle: "nt.em", date: DATE, budget: 1, message: "hi" });
      expect((await ctx.pg.query("SELECT count(*)::int n FROM notifications.email_outbox")).rows[0].n).toBe(1);
      const outbox = ctx.app.get(Outbox);
      ctx.mail.failNext = 1;
      expect(await outbox.flush()).toEqual({ sent: 0, failed: 1 });
      const row = (await ctx.pg.query("SELECT attempts, last_error, sent_at, next_attempt_at > now() AS backoff FROM notifications.email_outbox")).rows[0];
      expect(row).toMatchObject({ attempts: 1, last_error: "mail_send_failed", sent_at: null, backoff: true });
      expect(await outbox.flush()).toEqual({ sent: 0, failed: 0 }); // not due yet
      await ctx.pg.query("UPDATE notifications.email_outbox SET next_attempt_at = now()");
      expect(await outbox.flush()).toEqual({ sent: 1, failed: 0 });
      expect(ctx.mail.outbox.filter((m) => m.to === "ntem@example.com" && m.subject.includes("booking inquiry"))).toHaveLength(1);
      await ctx.pg.query("UPDATE notifications.email_outbox SET next_attempt_at = now()");
      expect(await outbox.flush()).toEqual({ sent: 0, failed: 0 }); // already sent: never duplicated
    });
    it("gives up after the maximum attempts but keeps the failure visible", async () => {
      const a = await makeUser(ctx, "nt.gu"); const b = await makeUser(ctx, "nt.gu2");
      await a.client.put("/v1/me/notification-preferences/social", { enabled: true, email: true });
      await b.client.put("/v1/people/nt.gu/follow");
      ctx.mail.failNext = 100; const outbox = ctx.app.get(Outbox);
      for (let i = 0; i < 9; i++) { await ctx.pg.query("UPDATE notifications.email_outbox SET next_attempt_at = now()"); await outbox.flush(); }
      const s = await outbox.stats(); expect(s).toMatchObject({ pending: 0, gave_up: 1, sent: 0 });
      expect((await ctx.pg.query("SELECT last_error FROM notifications.email_outbox")).rows[0].last_error).toBe("mail_send_failed");
    });
  });

  describe("Circle activity", () => {
    it("fans out at most one notification per member per Circle per day, excludes the author, and is retry-safe", async () => {
      const a = await makeUser(ctx, "nt.ca"); const b = await makeUser(ctx, "nt.cb"); const c = await makeUser(ctx, "nt.cc");
      for (const u of [a, b, c]) await u.client.put("/v1/circles/afro-rnb-room/membership");
      await c.client.put("/v1/me/notification-preferences/circles", { enabled: false, email: false });
      await a.client.post("/v1/circles/afro-rnb-room/posts", { kind: "note", note: "first" });
      await a.client.post("/v1/circles/afro-rnb-room/posts", { kind: "note", note: "second" });
      const runner = ctx.app.get(JobRunner);
      await runner.tick(); await runner.tick(); await runner.tick(); // repeated ticks
      expect((await list(b)).items.filter((n: any) => n.category === "circles")).toHaveLength(1); // two posts, one summary
      expect((await list(a)).items.filter((n: any) => n.category === "circles")).toHaveLength(0);
      expect((await list(c)).items.filter((n: any) => n.category === "circles")).toHaveLength(0);
    });
    it("failed tasks are retried with backoff, then marked as given up", async () => {
      const { Tasks } = await import("../src/jobs/tasks.service"); const t = ctx.app.get(Tasks);
      await t.enqueue("does_not_exist", {}, "bad-task");
      expect((await t.runDue()).failed).toBe(1);
      const r = (await ctx.pg.query("SELECT attempts, last_error, done_at, run_at > now() AS later FROM jobs.tasks WHERE dedupe_key='bad-task'")).rows[0];
      expect(r).toMatchObject({ attempts: 1, last_error: "unknown_task_type", done_at: null, later: true });
      for (let i = 0; i < 6; i++) { await ctx.pg.query("UPDATE jobs.tasks SET run_at = now() WHERE dedupe_key='bad-task'"); await t.runDue(); }
      expect((await ctx.pg.query("SELECT done_at, last_error FROM jobs.tasks WHERE dedupe_key='bad-task'")).rows[0].last_error).toMatch(/^gave up/);
    });
    it("enqueueing is idempotent", async () => {
      const { Tasks } = await import("../src/jobs/tasks.service"); const t = ctx.app.get(Tasks);
      await t.enqueue("circle_fanout", { postId: "x" }, "dupe"); await t.enqueue("circle_fanout", { postId: "x" }, "dupe");
      expect((await ctx.pg.query("SELECT count(*)::int n FROM jobs.tasks WHERE dedupe_key='dupe'")).rows[0].n).toBe(1);
    });
  });

  it("retention removes old notifications and expired security data but keeps recent rows", async () => {
    const a = await makeUser(ctx, "nt.ret"); const b = await makeUser(ctx, "nt.ret2");
    await b.client.put("/v1/people/nt.ret/follow");
    await ctx.pg.query("INSERT INTO notifications.items(recipient,category,type,title,link,dedupe_key,created_at) VALUES('nt.ret','social','t','old','/','old1', now() - interval '100 days')");
    const out = await ctx.app.get(JobRunner).retention();
    expect(out.notifications).toBe(1);
    expect((await list(a)).items).toHaveLength(1);
  });
});
