import { parseMusicLink } from "@mixmatch/contracts";
import { boot, Client, makeUser, reset, Ctx } from "./helpers";

describe("music link validation (shared contract)", () => {
  const ok = (u: string) => expect(parseMusicLink(u)).toMatchObject({ ok: true });
  const bad = (u: string, reason: string) => expect(parseMusicLink(u)).toEqual({ ok: false, reason });
  it("accepts supported providers over https, including subdomains", () => {
    ok("https://open.spotify.com/track/abc"); ok("https://music.apple.com/ng/album/x/1"); ok("https://youtu.be/abc"); ok("https://www.youtube.com/watch?v=abc");
    ok("https://soundcloud.com/a/b"); ok("https://audiomack.com/x/song/y"); ok("https://artist.bandcamp.com/track/z"); ok("https://www.boomplay.com/songs/1");
  });
  it("identifies the provider and drops fragments", () => {
    const r = parseMusicLink("https://open.spotify.com/track/abc#frag"); expect(r).toMatchObject({ ok: true, provider: "spotify", providerName: "Spotify" });
    expect((r as any).url).not.toContain("#");
  });
  it("rejects unsafe schemes", () => { bad("javascript:alert(1)", "https_required"); bad("data:text/html,<script>", "https_required"); bad("http://open.spotify.com/track/a", "https_required"); bad("ftp://open.spotify.com/x", "https_required"); bad("file:///etc/passwd", "https_required"); });
  it("rejects credentials, odd ports and look-alike or unknown hosts", () => {
    bad("https://user:pw@open.spotify.com/x", "credentials_not_allowed"); bad("https://open.spotify.com:8443/x", "bad_port");
    bad("https://open.spotify.com.evil.example/x", "unsupported_provider"); bad("https://evilspotify.com/x", "unsupported_provider"); bad("https://example.com/x", "unsupported_provider");
    bad("https://127.0.0.1/x", "unsupported_provider"); bad("https://localhost/x", "unsupported_provider"); bad("https://169.254.169.254/latest/meta-data", "unsupported_provider");
  });
  it("rejects malformed and oversized input", () => { bad("not a url", "invalid_url"); bad("", "invalid_url"); bad("https://open.spotify.com/" + "a".repeat(600), "too_long"); });
});

describe("Circle posts", () => {
  let ctx: Ctx;
  beforeAll(async () => { ctx = await boot(); });
  afterAll(() => ctx.close());
  beforeEach(() => reset(ctx.pg));
  const post = (note = "This one is a grower", extra: object = {}) => ({ kind: "track", title: "Free Mind", artist: "Tems", note, link: "https://open.spotify.com/track/abc", ...extra });
  const member = async (h: string, slug = "afro-rnb-room") => { const u = await makeUser(ctx, h); await u.client.put(`/v1/circles/${slug}/membership`); return u; };

  it("members can post with a music reference; it appears first in the feed and in the detail view", async () => {
    const a = await member("po.a");
    const r = await a.client.post("/v1/circles/afro-rnb-room/posts", post());
    expect(r.status).toBe(201); expect(r.body).toMatchObject({ title: "Free Mind", artist: "Tems", provider: "spotify", providerName: "Spotify", mine: true, by: "po.a" });
    const feed = (await new Client(ctx).get("/v1/circles/afro-rnb-room/posts")).body;
    expect(feed.items[0].id).toBe(r.body.id); expect(feed.items[0].mine).toBe(false);
    expect((await new Client(ctx).get(`/v1/posts/${r.body.id}`)).body.note).toBe("This one is a grower");
  });
  it("requires login, a profile and Circle membership", async () => {
    const nonmember = await makeUser(ctx, "po.non");
    expect((await new Client(ctx).post("/v1/circles/afro-rnb-room/posts", post())).status).toBe(401);
    expect((await nonmember.client.post("/v1/circles/afro-rnb-room/posts", post())).status).toBe(403);
    expect((await nonmember.client.post("/v1/circles/nope/posts", post())).status).toBe(404);
  });
  it("validates content: size limits, kinds, required fields, and rejects unsafe or unsupported links", async () => {
    const a = await member("po.val"); const P = "/v1/circles/afro-rnb-room/posts";
    expect((await a.client.post(P, post("x".repeat(501)))).status).toBe(400);
    expect((await a.client.post(P, post("ok", { title: "t".repeat(121) }))).status).toBe(400);
    expect((await a.client.post(P, post("ok", { kind: "video" }))).status).toBe(400);
    expect((await a.client.post(P, post("ok", { title: "" }))).status).toBe(400);           // a track needs a title
    expect((await a.client.post(P, post("   "))).status).toBe(400);
    for (const link of ["javascript:alert(1)", "http://open.spotify.com/x", "https://evil.example/x", "https://127.0.0.1/admin"]) expect((await a.client.post(P, post("ok", { link }))).status).toBe(400);
    expect((await a.client.post(P, post("ok", { by: "someone.else", id: "x" }))).status).toBe(400); // identity and ids are never client-supplied
    expect((await a.client.post(P, { kind: "note", note: "Just words, no link" })).status).toBe(201);
  });
  it("blocks duplicate submissions and floods", async () => {
    const a = await member("po.dup"); const P = "/v1/circles/afro-rnb-room/posts";
    expect((await a.client.post(P, post("same text"))).status).toBe(201);
    expect((await a.client.post(P, post("same text"))).status).toBe(409);
    let last = 0; for (let i = 0; i < 11; i++) last = (await a.client.post(P, post(`distinct ${i}`, { title: `T${i}` }))).status;
    expect(last).toBe(429);
  });
  it("only the author can edit or delete; others get 404; deleted posts disappear everywhere", async () => {
    const a = await member("po.own"); const b = await member("po.oth");
    const id = (await a.client.post("/v1/circles/afro-rnb-room/posts", post())).body.id;
    expect((await b.client.patch(`/v1/posts/${id}`, post("hijack"))).status).toBe(404);
    expect((await b.client.del(`/v1/posts/${id}`)).status).toBe(404);
    expect((await new Client(ctx).patch(`/v1/posts/${id}`, post("anon"))).status).toBe(401);
    const e = await a.client.patch(`/v1/posts/${id}`, post("edited text", { link: "" }));
    expect(e.status).toBe(200); expect(e.body).toMatchObject({ note: "edited text", edited: true }); expect(e.body.url).toBeUndefined();
    expect((await a.client.del(`/v1/posts/${id}`)).status).toBe(204);
    expect((await a.client.del(`/v1/posts/${id}`)).status).toBe(404);
    expect((await new Client(ctx).get(`/v1/posts/${id}`)).status).toBe(404);
    expect((await b.client.get("/v1/circles/afro-rnb-room/posts")).body.items.map((x: any) => x.id)).not.toContain(id);
    expect((await a.client.patch(`/v1/posts/${id}`, post("zombie"))).status).toBe(404);
  });
  it("paginates chronologically with stable cursors and no duplicates", async () => {
    const a = await member("po.page", "mix-feedback"); // no demo posts here, so ordering is fully controlled
    for (let i = 0; i < 5; i++) { await ctx.pg.query("INSERT INTO circles.drops(id, circle, by, title, artist, note, created_at) VALUES($1,'mix-feedback','po.page','T','A','n', now() - ($2 || ' minutes')::interval)", [`pg${i}`, String(i)]); }
    const p1 = (await a.client.get("/v1/circles/mix-feedback/posts?limit=2")).body;
    expect(p1.items.map((x: any) => x.id)).toEqual(["pg0", "pg1"]); expect(p1.nextCursor).toBeTruthy();
    const p2 = (await a.client.get(`/v1/circles/mix-feedback/posts?limit=2&cursor=${encodeURIComponent(p1.nextCursor)}`)).body;
    expect(p2.items.map((x: any) => x.id)).toEqual(["pg2", "pg3"]);
    const p3 = (await a.client.get(`/v1/circles/mix-feedback/posts?limit=2&cursor=${encodeURIComponent(p2.nextCursor)}`)).body;
    expect(p3.items.map((x: any) => x.id)).toEqual(["pg4"]); expect(p3.nextCursor).toBeNull();
    expect((await a.client.get("/v1/circles/mix-feedback/posts?cursor=garbage")).status).toBe(400);
  });
  it("hides posts by blocked authors in both directions and by suspended authors", async () => {
    const a = await member("po.b1"); const b = await member("po.b2");
    const id = (await b.client.post("/v1/circles/afro-rnb-room/posts", post())).body.id;
    const mine = (await a.client.post("/v1/circles/afro-rnb-room/posts", post("a's post", { title: "Other" }))).body.id;
    await a.client.put("/v1/people/po.b2/block");
    expect((await a.client.get(`/v1/posts/${id}`)).status).toBe(404);      // blocker no longer sees the blocked member's post
    expect((await b.client.get(`/v1/posts/${mine}`)).status).toBe(404);    // and vice versa
    expect((await b.client.get(`/v1/posts/${id}`)).status).toBe(200);      // authors always see their own
    await a.client.del("/v1/people/po.b2/block");
    await ctx.pg.query("UPDATE identity.users SET status='suspended' WHERE handle='po.b2'");
    expect((await a.client.get(`/v1/posts/${id}`)).status).toBe(404);
  });

  describe("members-only Circle isolation", () => {
    const SLUG = "mix-feedback";
    it("lists the Circle but exposes no content, members or post ids to non-members and anonymous visitors", async () => {
      const m = await member("pv.mem", SLUG); const out = await makeUser(ctx, "pv.out");
      const id = (await m.client.post(`/v1/circles/${SLUG}/posts`, { kind: "note", note: "Unreleased: please keep private" })).body.id;
      const detail = (c: Client) => c.get(`/v1/circles/${SLUG}`);
      for (const c of [new Client(ctx), out.client]) {
        const d = (await detail(c)).body;
        expect(d.locked).toBe(true); expect(d.drops).toEqual([]); expect(d.members).toEqual([]); expect(JSON.stringify(d)).not.toContain("Unreleased");
        expect((await c.get(`/v1/circles/${SLUG}/posts`)).status).toBe(403);
        expect((await c.get(`/v1/posts/${id}`)).status).toBe(404);
        expect((await c.get("/v1/drops")).body.map((x: any) => x.id)).not.toContain(id);
        expect(JSON.stringify((await c.get("/v1/drops")).body)).not.toContain("Unreleased");
      }
      expect((await out.client.put(`/v1/drops/${id}/save`)).status).toBe(404);
      expect((await out.client.post("/v1/reports", { targetType: "post", targetId: id, reason: "spam" })).status).toBe(404);
      expect((await out.client.post(`/v1/circles/${SLUG}/posts`, { kind: "note", note: "sneaking in" })).status).toBe(403);
      expect((await detail(m.client)).body.drops.map((x: any) => x.id)).toContain(id);
    });
    it("leaving the Circle immediately revokes access; rejoining restores it", async () => {
      const m = await member("pv.leave", SLUG); const id = (await m.client.post(`/v1/circles/${SLUG}/posts`, { kind: "note", note: "members only" })).body.id;
      await m.client.del(`/v1/circles/${SLUG}/membership`);
      expect((await m.client.get(`/v1/posts/${id}`)).status).toBe(404);
      expect((await m.client.get(`/v1/circles/${SLUG}/posts`)).status).toBe(403);
      await m.client.put(`/v1/circles/${SLUG}/membership`);
      expect((await m.client.get(`/v1/posts/${id}`)).status).toBe(200);
    });
    it("private posts never reach Discover music, saved lists or Mix Drops of non-members", async () => {
      const m = await member("pv.leak", SLUG); const out = await makeUser(ctx, "pv.out2");
      const id = (await m.client.post(`/v1/circles/${SLUG}/posts`, { kind: "track", title: "Secret Demo", artist: "Me", note: "wip" })).body.id;
      await ctx.pg.query("DELETE FROM mixdrop.editions");
      const { MixDrops, weekStartWAT } = await import("../src/jobs/mixdrop.service"); const mx = ctx.app.get(MixDrops);
      await mx.generateDue(new Date(), "pv.out2");
      const view = await mx.view("pv.out2", weekStartWAT(new Date()));
      expect(JSON.stringify(view)).not.toContain("Secret Demo"); expect(JSON.stringify(view)).not.toContain(id);
    });
  });
});
