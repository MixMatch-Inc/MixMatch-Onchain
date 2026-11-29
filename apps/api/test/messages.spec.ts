import { boot, Client, makeUser, reset, Ctx } from "./helpers";

describe("private messaging", () => {
  let ctx: Ctx;
  beforeAll(async () => { ctx = await boot(); });
  afterAll(() => ctx.close());
  beforeEach(() => reset(ctx.pg));
  const start = async (from: { client: Client }, to: string) => (await from.client.post("/v1/conversations", { handle: to }));
  const send = (u: { client: Client }, id: string, body: string, clientId?: string) => u.client.post(`/v1/conversations/${id}/messages`, { body, clientId });

  it("two members can start a conversation, exchange messages, and see history in order", async () => {
    const a = await makeUser(ctx, "ms.a"); const b = await makeUser(ctx, "ms.b");
    const id = (await start(a, "ms.b")).body.id;
    expect((await start(b, "ms.a")).body.id).toBe(id); // get-or-create: one conversation per pair
    expect((await send(a, id, "Hey, saw your set")).status).toBe(201);
    expect((await send(b, id, "Thanks! Friday?")).status).toBe(201);
    const t = (await a.client.get(`/v1/conversations/${id}`)).body;
    expect(t.messages.map((m: any) => [m.mine, m.body])).toEqual([[true, "Hey, saw your set"], [false, "Thanks! Friday?"]]);
    expect(t.conversation).toMatchObject({ canSend: true, other: { handle: "ms.b" } });
  });
  it("tracks unread counts per conversation and in the global counter until read", async () => {
    const a = await makeUser(ctx, "ms.ua"); const b = await makeUser(ctx, "ms.ub");
    const id = (await start(a, "ms.ub")).body.id;
    await send(a, id, "one"); await send(a, id, "two");
    expect((await b.client.get("/v1/conversations")).body[0]).toMatchObject({ unread: 2, preview: "two", lastMine: false });
    expect((await b.client.get("/v1/me/counts")).body.messages).toBe(2);
    expect((await a.client.get("/v1/conversations")).body[0].unread).toBe(0); // your own messages are never unread
    expect((await b.client.post(`/v1/conversations/${id}/read`)).status).toBe(204);
    expect((await b.client.get("/v1/conversations")).body[0].unread).toBe(0);
    expect((await b.client.get("/v1/me/counts")).body.messages).toBe(0);
  });
  it("creates one coalesced notification per conversation that never contains the message text, and read clears it", async () => {
    const a = await makeUser(ctx, "ms.na"); const b = await makeUser(ctx, "ms.nb");
    const id = (await start(a, "ms.nb")).body.id;
    await send(a, id, "super secret content"); await send(a, id, "more secret content");
    const n = (await b.client.get("/v1/me/notifications")).body.items.filter((x: any) => x.category === "messages");
    expect(n).toHaveLength(1); expect(JSON.stringify(n)).not.toContain("secret"); expect(n[0].link).toBe(`/messages/${id}`);
    await b.client.post(`/v1/conversations/${id}/read`);
    expect((await b.client.get("/v1/me/notifications")).body.items.find((x: any) => x.category === "messages").read).toBe(true);
    await send(a, id, "again"); // a fresh message re-raises the same notification as unread
    expect((await b.client.get("/v1/me/notifications")).body.items.find((x: any) => x.category === "messages").read).toBe(false);
  });
  it("paginates history backwards with stable cursors", async () => {
    const a = await makeUser(ctx, "ms.pa"); const b = await makeUser(ctx, "ms.pb");
    const id = (await start(a, "ms.pb")).body.id;
    for (let i = 1; i <= 5; i++) await send(a, id, `m${i}`);
    const p1 = (await b.client.get(`/v1/conversations/${id}?limit=2`)).body; expect(p1.messages.map((m: any) => m.body)).toEqual(["m4", "m5"]); expect(p1.nextBefore).toBeTruthy();
    const p2 = (await b.client.get(`/v1/conversations/${id}?limit=2&before=${p1.nextBefore}`)).body; expect(p2.messages.map((m: any) => m.body)).toEqual(["m2", "m3"]);
    const p3 = (await b.client.get(`/v1/conversations/${id}?limit=2&before=${p2.nextBefore}`)).body; expect(p3.messages.map((m: any) => m.body)).toEqual(["m1"]); expect(p3.nextBefore).toBeNull();
    expect((await b.client.get(`/v1/conversations/${id}?before=abc`)).status).toBe(400);
  });
  it("is isolated: a third account can neither read, send to, mark read, nor report into someone else's conversation", async () => {
    const a = await makeUser(ctx, "ms.ia"); const b = await makeUser(ctx, "ms.ib"); const spy = await makeUser(ctx, "ms.spy");
    const id = (await start(a, "ms.ib")).body.id; const mid = (await send(a, id, "private")).body.id;
    expect((await spy.client.get(`/v1/conversations/${id}`)).status).toBe(404);
    expect((await send(spy, id, "hi")).status).toBe(404);
    expect((await spy.client.post(`/v1/conversations/${id}/read`)).status).toBe(404);
    expect((await spy.client.post("/v1/reports", { targetType: "message", targetId: mid, reason: "spam" })).status).toBe(404);
    expect((await spy.client.get("/v1/conversations")).body).toEqual([]);
    expect((await new Client(ctx).get(`/v1/conversations/${id}`)).status).toBe(401);
    expect((await spy.client.get("/v1/conversations/not-a-uuid")).status).toBe(400);
    expect((await spy.client.get("/v1/me/export")).body.messagesSentByYou).toEqual([]);
  });
  it("validates eligibility: self, unknown, demo profiles, suspended, and members who turned messages off", async () => {
    const a = await makeUser(ctx, "ms.ea"); const off = await makeUser(ctx, "ms.off");
    expect((await start(a, "ms.ea")).status).toBe(400);
    expect((await start(a, "ghost.user")).status).toBe(404);
    expect((await start(a, "dele.beats")).status).toBe(409); // fictional demo profile
    await off.client.patch("/v1/me/profile", { name: "Off", city: "lagos", roles: ["dj"], bio: "", allowMessages: false });
    expect((await start(a, "ms.off")).status).toBe(403);
    expect((await new Client(ctx).post("/v1/conversations", { handle: "ms.off" })).status).toBe(401);
    await off.client.patch("/v1/me/profile", { name: "Off", city: "lagos", roles: ["dj"], bio: "", allowMessages: true });
    await ctx.pg.query("UPDATE identity.users SET status='suspended' WHERE handle='ms.off'");
    expect((await start(a, "ms.off")).status).toBe(404);
  });
  it("validates content: empty, whitespace, oversize; floods are rate limited; clientId makes retries idempotent", async () => {
    const a = await makeUser(ctx, "ms.va"); const b = await makeUser(ctx, "ms.vb"); const id = (await start(a, "ms.vb")).body.id;
    expect((await send(a, id, "")).status).toBe(400); expect((await send(a, id, "   ")).status).toBe(400); expect((await send(a, id, "x".repeat(1001))).status).toBe(400);
    expect((await a.client.post(`/v1/conversations/${id}/messages`, { body: "hi", sender: "ms.vb" })).status).toBe(400); // sender is never client-supplied
    const first = await send(a, id, "retry me", "c1"); const again = await send(a, id, "retry me", "c1");
    expect(first.status).toBe(201); expect(again.body.id).toBe(first.body.id);
    expect((await a.client.get(`/v1/conversations/${id}`)).body.messages.filter((m: any) => m.body === "retry me")).toHaveLength(1);
    let last = 0; for (let i = 0; i < 32; i++) last = (await send(a, id, `spam ${i}`)).status; expect(last).toBe(429);
  });
  it("stores hostile content as inert text (rendering is text-only) and does not auto-link", async () => {
    const a = await makeUser(ctx, "ms.xa"); const b = await makeUser(ctx, "ms.xb"); const id = (await start(a, "ms.xb")).body.id;
    const evil = `<img src=x onerror=alert(1)><script>alert(1)</script> javascript:alert(1)`;
    expect((await send(a, id, evil)).status).toBe(201);
    expect((await b.client.get(`/v1/conversations/${id}`)).body.messages[0].body).toBe(evil); // returned verbatim as JSON text; the web UI renders it as a text node
  });

  describe("blocking", () => {
    it("hides the conversation from both parties and stops sending immediately; unblocking restores history", async () => {
      const a = await makeUser(ctx, "ms.ba"); const b = await makeUser(ctx, "ms.bb"); const id = (await start(a, "ms.bb")).body.id;
      await send(a, id, "before block"); await send(b, id, "reply");
      await a.client.put("/v1/people/ms.bb/block");
      for (const u of [a, b]) {
        expect((await send(u, id, "after block")).status).toBe(404);
        expect((await u.client.get(`/v1/conversations/${id}`)).status).toBe(404);
        expect((await u.client.get("/v1/conversations")).body).toEqual([]);
      }
      expect((await start(b, "ms.ba")).status).toBe(404); expect((await start(a, "ms.bb")).status).toBe(404); // neither can initiate
      expect((await b.client.get("/v1/me/counts")).body.messages).toBe(0); // blocked messages do not count as unread
      await a.client.del("/v1/people/ms.bb/block");
      expect((await a.client.get(`/v1/conversations/${id}`)).body.messages.map((m: any) => m.body)).toEqual(["before block", "reply"]);
    });
    it("a blocked member cannot keep notifying the blocker", async () => {
      const a = await makeUser(ctx, "ms.nba"); const b = await makeUser(ctx, "ms.nbb"); const id = (await start(a, "ms.nbb")).body.id;
      await b.client.put("/v1/people/ms.nba/block");
      await send(a, id, "still here?").catch(() => {});
      expect((await b.client.get("/v1/me/notifications")).body.items.filter((n: any) => n.category === "messages")).toHaveLength(0);
    });
  });

  describe("reporting and moderation", () => {
    const staff = async () => { const s = await makeUser(ctx, "ms.staff"); await ctx.pg.query("UPDATE identity.accounts SET is_staff = true WHERE email = $1", [s.email]); await ctx.pg.query("DELETE FROM auth.login_codes"); const c = new Client(ctx); await c.login(s.email); return c; };
    it("reports capture only the reported message; staff can remove it; the sender is notified and can appeal; overturn restores it", async () => {
      const a = await makeUser(ctx, "ms.ra"); const b = await makeUser(ctx, "ms.rb"); const s = await staff();
      const id = (await start(a, "ms.rb")).body.id;
      await send(a, id, "harmless earlier message"); const bad = (await send(a, id, "abusive text")).body.id;
      expect((await b.client.post("/v1/reports", { targetType: "message", targetId: bad, reason: "harassment" })).status).toBe(201);
      expect((await a.client.post("/v1/reports", { targetType: "message", targetId: bad, reason: "spam" })).status).toBe(400); // cannot report your own message
      const q = (await s.get("/v1/admin/reports")).body[0];
      expect(q).toMatchObject({ target_type: "message", priority: "high", snapshot: "@ms.ra: abusive text" }); expect(JSON.stringify(q)).not.toContain("harmless earlier");
      expect((await s.post(`/v1/admin/reports/${q.id}/resolve`, { action: "remove_message", reason: "Abusive language" })).status).toBe(200);
      expect((await b.client.get(`/v1/conversations/${id}`)).body.messages.find((m: any) => m.id === bad)).toMatchObject({ removed: true, body: "" });
      const dec = (await a.client.get("/v1/me/decisions")).body[0]; expect(dec).toMatchObject({ action: "remove_message", canAppeal: true });
      expect((await a.client.get("/v1/me/notifications")).body.items.some((n: any) => n.category === "moderation")).toBe(true);
      expect((await a.client.post(`/v1/decisions/${dec.id}/appeal`, { statement: "It was a quote from a song lyric" })).status).toBe(201);
      const ap = (await s.get("/v1/admin/appeals")).body[0];
      expect((await s.post(`/v1/admin/appeals/${ap.id}/resolve`, { outcome: "overturn", note: "Context accepted" })).status).toBe(200);
      expect((await b.client.get(`/v1/conversations/${id}`)).body.messages.find((m: any) => m.id === bad)).toMatchObject({ removed: false, body: "abusive text" });
    });
  });
});
