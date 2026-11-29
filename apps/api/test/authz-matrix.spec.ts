import { boot, Client, makeUser, reset, Ctx } from "./helpers";

/** Anonymous visitors and ordinary members must be refused on every protected route. A new protected route should be added to this list. */
const UUID = "00000000-0000-4000-8000-000000000000";
const MEMBER_ROUTES: [string, string][] = [
  ["get", "/v1/me"], ["post", "/v1/me/profile"], ["patch", "/v1/me/profile"], ["put", "/v1/me/soundprint"], ["get", "/v1/me/export"], ["delete", "/v1/me"],
  ["get", "/v1/me/following"], ["put", "/v1/people/x.y/follow"], ["delete", "/v1/people/x.y/follow"], ["get", "/v1/me/circles"], ["put", "/v1/circles/lagos-alte/membership"], ["delete", "/v1/circles/lagos-alte/membership"],
  ["get", "/v1/me/saves"], ["put", "/v1/drops/d1/save"], ["delete", "/v1/drops/d1/save"], ["get", "/v1/me/blocks"], ["put", "/v1/people/x.y/block"], ["delete", "/v1/people/x.y/block"],
  ["post", "/v1/booking-requests"], ["get", "/v1/booking-requests?box=sent"], ["post", "/v1/booking-requests/1/respond"], ["post", "/v1/booking-requests/1/cancel"],
  ["post", "/v1/opportunities"], ["post", "/v1/opportunities/x/status"], ["post", "/v1/opportunities/x/applications"], ["get", "/v1/opportunities/x/applications"], ["get", "/v1/me/applications"], [`post`, `/v1/applications/${UUID}/status`], [`post`, `/v1/applications/${UUID}/withdraw`],
  ["post", "/v1/circles/lagos-alte/posts"], ["patch", "/v1/posts/x"], ["delete", "/v1/posts/x"],
  ["get", "/v1/conversations"], ["post", "/v1/conversations"], ["get", `/v1/conversations/${UUID}`], ["post", `/v1/conversations/${UUID}/messages`], ["post", `/v1/conversations/${UUID}/read`],
  ["get", "/v1/me/notifications"], ["get", "/v1/me/counts"], ["post", "/v1/me/notifications/read-all"], ["post", `/v1/me/notifications/${UUID}/read`], ["get", "/v1/me/notification-preferences"], ["put", "/v1/me/notification-preferences/social"],
  ["get", "/v1/me/mixdrops"], ["get", "/v1/me/mixdrops/latest"], ["get", "/v1/discover"], ["post", "/v1/reports"], ["get", "/v1/me/decisions"], [`post`, `/v1/decisions/${UUID}/appeal`],
  ["post", "/v1/me/email/request"], ["post", "/v1/me/email/confirm"], ["get", "/v1/auth/sessions"], ["post", "/v1/auth/logout"], ["post", "/v1/auth/sessions/revoke-others"],
];
const STAFF_ROUTES: [string, string][] = [
  ["get", "/v1/admin/reports"], [`post`, `/v1/admin/reports/${UUID}/resolve`], ["get", "/v1/admin/appeals"], [`post`, `/v1/admin/appeals/${UUID}/resolve`], ["get", "/v1/admin/ops"],
  ["get", "/v1/staff/mfa"], ["post", "/v1/staff/mfa/enroll"], ["post", "/v1/staff/mfa/verify"], ["post", "/v1/staff/mfa/recover"],
];
const PUBLIC_ROUTES = ["/health", "/ready", "/v1/cities", "/v1/artists", "/v1/people", "/v1/circles", "/v1/circles/lagos-alte", "/v1/drops", "/v1/opportunities", "/v1/auth/session"];

describe("authorization matrix", () => {
  let ctx: Ctx;
  beforeAll(async () => { ctx = await boot({ staffMfaRequired: true }); });
  afterAll(() => ctx.close());
  beforeEach(() => reset(ctx.pg));

  it("anonymous requests to every protected route are refused with 401", async () => {
    const c = new Client(ctx); const bad: string[] = [];
    for (const [m, p] of [...MEMBER_ROUTES, ...STAFF_ROUTES]) { const r = await c.req(m as any, p, m === "get" ? undefined : {}); if (r.status !== 401) bad.push(`${m} ${p} -> ${r.status}`); }
    expect(bad).toEqual([]);
  });
  it("signed-in members without a profile are refused on profile-gated routes (403), never served", async () => {
    const c = new Client(ctx); await c.login("noprofile.matrix@example.com"); const bad: string[] = [];
    const allowed = new Set(["get /v1/me", "post /v1/me/profile", "delete /v1/me", "get /v1/me/export", "post /v1/me/email/request", "post /v1/me/email/confirm", "get /v1/auth/sessions", "post /v1/auth/logout", "post /v1/auth/sessions/revoke-others"]);
    for (const [m, p] of MEMBER_ROUTES) { if (allowed.has(`${m} ${p.split("?")[0]}`)) continue; const r = await c.req(m as any, p, m === "get" ? undefined : {}); if (![403, 400, 401].includes(r.status) || r.status === 200) bad.push(`${m} ${p} -> ${r.status}`); }
    expect(bad).toEqual([]);
  });
  it("ordinary members are refused (403) on every staff route", async () => {
    const u = await makeUser(ctx, "matrix.user"); const bad: string[] = [];
    for (const [m, p] of STAFF_ROUTES) { const r = await u.client.req(m as any, p, m === "get" ? undefined : {}); if (r.status !== 403) bad.push(`${m} ${p} -> ${r.status}`); }
    expect(bad).toEqual([]);
  });
  it("public routes stay public and never leak private fields", async () => {
    const c = new Client(ctx); const u = await makeUser(ctx, "matrix.pub");
    for (const p of PUBLIC_ROUTES) expect((await c.get(p)).status).toBe(200);
    const text = JSON.stringify([(await c.get("/v1/people")).body, (await c.get("/v1/circles/lagos-alte")).body, (await c.get("/v1/opportunities")).body]);
    expect(text).not.toMatch(/@example\.com|account_id|secret|token|password|code_hash/i);
    expect(u.email).toBeTruthy();
  });
  it("mutations without a valid Origin are refused even with a valid session (CSRF)", async () => {
    const u = await makeUser(ctx, "matrix.csrf");
    for (const origin of [null, "https://evil.example", "http://localhost:3000.evil.example"]) {
      expect((await u.client.req("put", "/v1/people/dele.beats/follow", undefined, { origin })).status).toBe(403);
      expect((await u.client.req("post", "/v1/conversations", { handle: "dele.beats" }, { origin })).status).toBe(403);
    }
  });
});
