import { boot, Client, makeUser, reset, Ctx } from "./helpers";
const DATE = new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10);
const gig = (extra: object = {}) => ({ kind: "DJ set", title: "Friday warm-up slot", city: "lagos", eventDate: DATE, feeMin: 100000, feeMax: 200000, wants: ["dj"], blurb: "90 minutes.", ...extra });

describe("gig applications", () => {
  let ctx: Ctx;
  beforeAll(async () => { ctx = await boot(); });
  afterAll(() => ctx.close());
  beforeEach(() => reset(ctx.pg));
  const setup = async (tag: string) => {
    const poster = await makeUser(ctx, `g.${tag}.post`, { roles: ["promoter"] });
    const applicant = await makeUser(ctx, `g.${tag}.dj`, { roles: ["dj"] });
    const id = (await poster.client.post("/v1/opportunities", gig())).body.id as string;
    return { poster, applicant, id };
  };

  it("posting requires a profile and validates fields", async () => {
    const p = await makeUser(ctx, "g.val", { roles: ["promoter"] });
    expect((await new Client(ctx).post("/v1/opportunities", gig())).status).toBe(401);
    expect((await p.client.post("/v1/opportunities", gig({ eventDate: "2001-01-01" }))).status).toBe(400);
    expect((await p.client.post("/v1/opportunities", gig({ feeMin: 500, feeMax: 100 }))).status).toBe(400);
    expect((await p.client.post("/v1/opportunities", gig({ kind: "Wedding" }))).status).toBe(400);
    expect((await p.client.post("/v1/opportunities", gig({ city: "atlantis" }))).status).toBe(400);
    expect((await p.client.post("/v1/opportunities", gig({ by: "someone.else" }))).status).toBe(400);
    expect((await p.client.post("/v1/opportunities", gig())).status).toBe(201);
  });
  it("new gigs are visible publicly and attributed to the session user", async () => {
    const { id } = await setup("pub");
    const g = (await new Client(ctx).get("/v1/opportunities")).body.find((x: any) => x.id === id);
    expect(g).toMatchObject({ by: "g.pub.post", status: "open", applicants: 0 });
  });
  it("applies, persists, shows status to the applicant, and counts for the poster", async () => {
    const { poster, applicant, id } = await setup("apply");
    const r = await applicant.client.post(`/v1/opportunities/${id}/applications`, { note: "I play Lagos weekly.", ask: 150000 });
    expect(r.status).toBe(201);
    const mine = (await applicant.client.get("/v1/me/applications")).body;
    expect(mine).toHaveLength(1); expect(mine[0]).toMatchObject({ status: "applied", ask: 150000, gig: { id } });
    expect((await applicant.client.get("/v1/opportunities")).body.find((x: any) => x.id === id)).toMatchObject({ applicants: 1, myApplication: { status: "applied" } });
    const forPoster = (await poster.client.get(`/v1/opportunities/${id}/applications`)).body;
    expect(forPoster).toHaveLength(1); expect(forPoster[0].applicant.handle).toBe("g.apply.dj");
  });
  it("blocks own-gig applications, duplicates, role mismatches, closed gigs and anonymous users", async () => {
    const { poster, applicant, id } = await setup("rules");
    expect((await poster.client.post(`/v1/opportunities/${id}/applications`, { note: "me" })).status).toBe(400);
    expect((await new Client(ctx).post(`/v1/opportunities/${id}/applications`, { note: "x" })).status).toBe(401);
    const fan = await makeUser(ctx, "g.rules.fan", { roles: ["fan"] });
    expect((await fan.client.post(`/v1/opportunities/${id}/applications`, { note: "x" })).status).toBe(409);
    expect((await applicant.client.post(`/v1/opportunities/${id}/applications`, { note: "" })).status).toBe(400);
    expect((await applicant.client.post(`/v1/opportunities/${id}/applications`, { note: "ok", ask: -5 })).status).toBe(400);
    expect((await applicant.client.post(`/v1/opportunities/${id}/applications`, { note: "ok" })).status).toBe(201);
    expect((await applicant.client.post(`/v1/opportunities/${id}/applications`, { note: "again" })).status).toBe(409);
    expect((await poster.client.post(`/v1/opportunities/${id}/status`, { status: "closed" })).status).toBe(200);
    const late = await makeUser(ctx, "g.rules.late", { roles: ["dj"] });
    expect((await late.client.post(`/v1/opportunities/${id}/applications`, { note: "late" })).status).toBe(404); // closed gigs are invisible to everyone but the poster
    expect((await applicant.client.post(`/v1/opportunities/nope/applications`, { note: "x" })).status).toBe(404);
  });
  it("only the poster can list applicants (everyone else gets 404, including applicants)", async () => {
    const { applicant, id } = await setup("list"); const other = await makeUser(ctx, "g.list.oth", { roles: ["dj"] });
    await applicant.client.post(`/v1/opportunities/${id}/applications`, { note: "x" });
    expect((await applicant.client.get(`/v1/opportunities/${id}/applications`)).status).toBe(404);
    expect((await other.client.get(`/v1/opportunities/${id}/applications`)).status).toBe(404);
    expect((await new Client(ctx).get(`/v1/opportunities/${id}/applications`)).status).toBe(401);
  });
  it("follows the status machine: applied → shortlisted → accepted, with illegal jumps rejected", async () => {
    const { poster, applicant, id } = await setup("sm");
    const appId = (await applicant.client.post(`/v1/opportunities/${id}/applications`, { note: "x" })).body.id;
    const set = (s: string) => poster.client.post(`/v1/applications/${appId}/status`, { status: s });
    expect((await set("accepted")).status).toBe(409);        // cannot skip shortlist
    expect((await set("withdrawn")).status).toBe(400);       // posters cannot withdraw on behalf
    expect((await set("shortlisted")).status).toBe(200);
    expect((await set("shortlisted")).status).toBe(409);
    expect((await set("accepted")).status).toBe(200);
    expect((await set("declined")).status).toBe(409);        // terminal
    expect((await applicant.client.get("/v1/me/applications")).body[0].status).toBe("accepted");
    expect((await applicant.client.post(`/v1/applications/${appId}/withdraw`)).status).toBe(409); // accepted cannot be withdrawn
  });
  it("applicants cannot change their own status or anyone else's; non-posters get 404", async () => {
    const { poster, applicant, id } = await setup("auth"); const other = await makeUser(ctx, "g.auth.oth", { roles: ["promoter"] });
    const appId = (await applicant.client.post(`/v1/opportunities/${id}/applications`, { note: "x" })).body.id;
    expect((await applicant.client.post(`/v1/applications/${appId}/status`, { status: "accepted" })).status).toBe(404);
    expect((await other.client.post(`/v1/applications/${appId}/status`, { status: "declined" })).status).toBe(404);
    expect((await other.client.post(`/v1/applications/${appId}/withdraw`)).status).toBe(404);
    expect((await poster.client.post(`/v1/applications/not-a-uuid/status`, { status: "declined" })).status).toBe(400);
    expect((await poster.client.post(`/v1/opportunities/${id}/status`, { status: "closed" })).status).toBe(200);
    expect((await applicant.client.post(`/v1/opportunities/${id}/status`, { status: "open" })).status).toBe(404); // only the poster controls the gig
  });
  it("applicants can withdraw while applied or shortlisted; withdrawn is terminal and hidden from the poster", async () => {
    const { poster, applicant, id } = await setup("wd");
    const appId = (await applicant.client.post(`/v1/opportunities/${id}/applications`, { note: "x" })).body.id;
    expect((await applicant.client.post(`/v1/applications/${appId}/withdraw`)).status).toBe(200);
    expect((await applicant.client.post(`/v1/applications/${appId}/withdraw`)).status).toBe(409);
    expect((await poster.client.post(`/v1/applications/${appId}/status`, { status: "shortlisted" })).status).toBe(409);
    expect((await poster.client.get(`/v1/opportunities/${id}/applications`)).body).toEqual([]);
    expect((await applicant.client.post(`/v1/opportunities/${id}/applications`, { note: "retry" })).status).toBe(409); // one application per gig
  });
  it("closed gigs vanish from the public list but remain visible to their poster", async () => {
    const { poster, id } = await setup("cl");
    await poster.client.post(`/v1/opportunities/${id}/status`, { status: "closed" });
    expect((await new Client(ctx).get("/v1/opportunities")).body.find((x: any) => x.id === id)).toBeUndefined();
    expect((await poster.client.get("/v1/opportunities")).body.find((x: any) => x.id === id)).toMatchObject({ status: "closed", mine: true });
  });
});
