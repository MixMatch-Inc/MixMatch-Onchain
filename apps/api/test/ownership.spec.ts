import { ARTISTS5, boot, Client, makeUser, reset, Ctx } from "./helpers";

describe("profiles, Soundprint and ownership", () => {
  let ctx: Ctx;
  beforeAll(async () => { ctx = await boot(); });
  afterAll(() => ctx.close());
  beforeEach(() => reset(ctx.pg));

  it("requires a profile before profile-gated actions", async () => {
    const c = new Client(ctx); await c.login("noprofile@example.com");
    expect((await c.put("/v1/me/soundprint", {})).status).toBe(403);
    expect((await c.put("/v1/people/dele.beats/follow")).status).toBe(403);
    const me = await c.get("/v1/me"); expect(me.body.profile).toBeNull();
  });
  it("validates handles: format, reserved words, uniqueness (also against demo handles)", async () => {
    const c = new Client(ctx); await c.login("h@example.com");
    const base = { name: "N", city: "lagos", roles: ["dj"], bio: "" };
    expect((await c.post("/v1/me/profile", { ...base, handle: "A B" })).status).toBe(400);
    expect((await c.post("/v1/me/profile", { ...base, handle: "ab" })).status).toBe(400);
    expect((await c.post("/v1/me/profile", { ...base, handle: "admin" })).status).toBe(400);
    expect((await c.post("/v1/me/profile", { ...base, handle: "dele.beats" })).status).toBe(409);
    expect((await c.post("/v1/me/profile", { ...base, handle: "valid.name", city: "atlantis" })).status).toBe(400);
    expect((await c.post("/v1/me/profile", { ...base, handle: "valid.name", roles: ["wizard"] })).status).toBe(400);
    const ok = await c.post("/v1/me/profile", { ...base, handle: "valid.name" });
    expect(ok.status).toBe(201); expect(ok.body.demo).toBe(false);
    expect((await c.post("/v1/me/profile", { ...base, handle: "second.one" })).status).toBe(409); // one profile per account
  });
  it("persists profile edits and the Soundprint across sessions, deriving scenes server-side", async () => {
    const u = await makeUser(ctx, "persist.me");
    expect((await u.client.patch("/v1/me/profile", { name: "Persisted", city: "abuja", roles: ["producer"], bio: "hello", available: false, discoverable: true })).status).toBe(200);
    await ctx.pg.query("DELETE FROM auth.login_codes");
    const fresh = new Client(ctx); await fresh.login(u.email);
    const me = (await fresh.get("/v1/me")).body.profile;
    expect(me).toMatchObject({ handle: "persist.me", name: "Persisted", city: "abuja", roles: ["producer"], available: false });
    expect(me.artists).toEqual(expect.arrayContaining(ARTISTS5)); expect(me.scenes).toContain("Alté");
  });
  it("rejects client-supplied scenes and unknown artists; enforces limits", async () => {
    const u = await makeUser(ctx, "sp.valid");
    const body = { artists: ARTISTS5, moods: ["focus"], intent: [], anthemTitle: "", anthemArtist: "", obsession: "" };
    expect((await u.client.put("/v1/me/soundprint", { ...body, scenes: ["Fake"] })).status).toBe(400);
    expect((await u.client.put("/v1/me/soundprint", { ...body, artists: [...ARTISTS5.slice(0, 4), "Nobody Real"] })).status).toBe(400);
    expect((await u.client.put("/v1/me/soundprint", { ...body, artists: ARTISTS5.slice(0, 4) })).status).toBe(400);
    expect((await u.client.put("/v1/me/soundprint", { ...body, moods: ["not-a-mood"] })).status).toBe(400);
    expect((await u.client.put("/v1/me/soundprint", { ...body, obsession: "x".repeat(141) })).status).toBe(400);
  });
  it("users can only modify their own profile: the target is always the session's handle", async () => {
    const a = await makeUser(ctx, "owner.a"); const b = await makeUser(ctx, "owner.b");
    await b.client.patch("/v1/me/profile", { name: "B Renamed", city: "lagos", roles: ["dj"], bio: "" });
    expect((await a.client.get("/v1/people/owner.a")).body.name).not.toBe("B Renamed");
    expect((await a.client.get("/v1/people/owner.b")).body.name).toBe("B Renamed");
    expect((await new Client(ctx).patch("/v1/me/profile", { name: "x", city: "lagos", roles: ["dj"], bio: "" })).status).toBe(401);
  });
  it("does not expose email or account identifiers on public profiles", async () => {
    const u = await makeUser(ctx, "priv.addr");
    const pub = JSON.stringify((await new Client(ctx).get("/v1/people/priv.addr")).body);
    expect(pub).not.toContain("@example.com"); expect(pub).not.toMatch(/account_?id|email/i);
    expect(JSON.stringify((await new Client(ctx).get("/v1/people")).body)).not.toContain("@example.com");
  });

  describe("follows", () => {
    it("persist, are idempotent, and can be undone", async () => {
      const a = await makeUser(ctx, "fol.a"); await makeUser(ctx, "fol.b");
      expect((await a.client.put("/v1/people/fol.b/follow")).status).toBe(204);
      expect((await a.client.put("/v1/people/fol.b/follow")).status).toBe(204);
      expect((await a.client.get("/v1/me/following")).body).toEqual(["fol.b"]);
      await ctx.pg.query("DELETE FROM auth.login_codes"); const again = new Client(ctx); await again.login(a.email);
      expect((await again.get("/v1/me/following")).body).toEqual(["fol.b"]);
      expect((await again.del("/v1/people/fol.b/follow")).status).toBe(204);
      expect((await again.get("/v1/me/following")).body).toEqual([]);
    });
    it("cannot follow yourself, unknown users, or act without a session", async () => {
      const a = await makeUser(ctx, "fol.self");
      expect((await a.client.put("/v1/people/fol.self/follow")).status).toBe(400);
      expect((await a.client.put("/v1/people/ghost.user/follow")).status).toBe(404);
      expect((await new Client(ctx).put("/v1/people/dele.beats/follow")).status).toBe(401);
    });
    it("one user's follow list is invisible to another", async () => {
      const a = await makeUser(ctx, "fol.pa"); const b = await makeUser(ctx, "fol.pb");
      await a.client.put("/v1/people/dele.beats/follow");
      expect((await b.client.get("/v1/me/following")).body).toEqual([]);
    });
  });

  describe("Circle membership and saved discoveries", () => {
    it("join/leave persist; member counts are computed from real memberships", async () => {
      const a = await makeUser(ctx, "cir.a");
      const before = (await a.client.get("/v1/circles/afro-rnb-room")).body.circle.members;
      expect((await a.client.put("/v1/circles/afro-rnb-room/membership")).status).toBe(204);
      expect((await a.client.put("/v1/circles/afro-rnb-room/membership")).status).toBe(204);
      const after = (await a.client.get("/v1/circles/afro-rnb-room")).body;
      expect(after.circle.members).toBe(before + 1); expect(after.circle.joined).toBe(true);
      expect((await a.client.get("/v1/me/circles")).body).toEqual(["afro-rnb-room"]);
      expect((await new Client(ctx).get("/v1/circles/afro-rnb-room")).body.circle.joined).toBe(false);
      expect((await a.client.del("/v1/circles/afro-rnb-room/membership")).status).toBe(204);
      expect((await a.client.get("/v1/circles/afro-rnb-room")).body.circle.members).toBe(before);
    });
    it("unknown circles 404; anonymous 401", async () => {
      const a = await makeUser(ctx, "cir.b");
      expect((await a.client.put("/v1/circles/nope/membership")).status).toBe(404);
      expect((await new Client(ctx).put("/v1/circles/lagos-alte/membership")).status).toBe(401);
    });
    it("saved discoveries persist per user and update the public count", async () => {
      const a = await makeUser(ctx, "sav.a"); const b = await makeUser(ctx, "sav.b");
      const base = (await a.client.get("/v1/drops")).body.find((d: any) => d.id === "d1").saves;
      expect((await a.client.put("/v1/drops/d1/save")).status).toBe(204);
      const mineA = (await a.client.get("/v1/drops")).body.find((d: any) => d.id === "d1");
      expect(mineA.saved).toBe(true); expect(mineA.saves).toBe(base + 1);
      expect((await b.client.get("/v1/drops")).body.find((d: any) => d.id === "d1").saved).toBe(false);
      expect((await b.client.get("/v1/me/saves")).body).toEqual([]);
      expect((await a.client.get("/v1/me/saves")).body.map((d: any) => d.id)).toEqual(["d1"]);
      expect((await a.client.put("/v1/drops/nope/save")).status).toBe(404);
      expect((await a.client.del("/v1/drops/d1/save")).status).toBe(204);
    });
  });

  describe("privacy", () => {
    it("discoverable=false removes you from listings but not from a direct link", async () => {
      const a = await makeUser(ctx, "priv.hidden", { discoverable: false });
      const list = (await new Client(ctx).get("/v1/people")).body.map((p: any) => p.handle);
      expect(list).not.toContain("priv.hidden");
      expect((await new Client(ctx).get("/v1/people/priv.hidden")).status).toBe(200);
      const viewer = await makeUser(ctx, "priv.viewer");
      expect((await viewer.client.get("/v1/discover")).body.map((x: any) => x.person.handle)).not.toContain("priv.hidden");
    });
    it("exports only the caller's own data", async () => {
      const a = await makeUser(ctx, "exp.a"); const b = await makeUser(ctx, "exp.b");
      await a.client.put("/v1/people/exp.b/follow"); await b.client.put("/v1/circles/lagos-alte/membership");
      const ex = (await a.client.get("/v1/me/export")).body;
      expect(ex.account.email).toBe(a.email); expect(ex.following.map((f: any) => f.followee)).toEqual(["exp.b"]);
      expect(ex.circles).toEqual([]); expect(JSON.stringify(ex)).not.toContain(b.email);
    });
    it("account deletion needs a recent sign-in and the correct confirmation, then removes everything", async () => {
      const a = await makeUser(ctx, "del.a"); await makeUser(ctx, "del.b");
      await a.client.put("/v1/people/del.b/follow"); await a.client.put("/v1/circles/lagos-alte/membership");
      expect((await a.client.del("/v1/me", { confirm: "wrong" })).status).toBe(400);
      await ctx.pg.query("UPDATE auth.sessions SET created_at = now() - interval '1 hour'");
      expect((await a.client.del("/v1/me", { confirm: "del.a" })).status).toBe(403);
      await ctx.pg.query("UPDATE auth.sessions SET created_at = now()");
      expect((await a.client.del("/v1/me", { confirm: "del.a" })).status).toBe(204);
      expect((await a.client.get("/v1/me")).status).toBe(401);
      expect((await new Client(ctx).get("/v1/people/del.a")).status).toBe(404);
      expect((await ctx.pg.query("SELECT count(*)::int n FROM social.follows WHERE follower='del.a'")).rows[0].n).toBe(0);
      expect((await ctx.pg.query("SELECT count(*)::int n FROM identity.accounts WHERE email='dela@example.com'")).rows[0].n).toBe(0);
      expect((await ctx.pg.query("SELECT count(*)::int n FROM circles.members WHERE handle='del.a'")).rows[0].n).toBe(0);
    });
  });
});
