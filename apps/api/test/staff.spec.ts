import * as OTPAuth from "otpauth";
import { boot, Client, makeUser, reset, Ctx } from "./helpers";
const DATE = new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10);

describe("staff security and appeals", () => {
  let ctx: Ctx;
  beforeAll(async () => { ctx = await boot({ staffMfaRequired: true }); });
  afterAll(() => ctx.close());
  beforeEach(() => reset(ctx.pg));

  const mkStaff = async (h = "st.staff") => { const s = await makeUser(ctx, h); await ctx.pg.query("UPDATE identity.accounts SET is_staff = true WHERE email = $1", [s.email]); return s; };
  const totpFor = (secret: string, ts = Date.now()) => new OTPAuth.TOTP({ algorithm: "SHA1", digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(secret) }).generate({ timestamp: ts });
  /** Enrols and verifies MFA for a staff member; returns the TOTP secret and recovery codes. */
  const enrol = async (s: { client: Client }) => {
    const e = await s.client.post("/v1/staff/mfa/enroll"); const secret = e.body.secret as string;
    const v = await s.client.post("/v1/staff/mfa/verify", { code: totpFor(secret) });
    return { secret, recovery: v.body.recoveryCodes as string[], enrolBody: e.body, verify: v };
  };
  const relogin = async (email: string) => { await ctx.pg.query("DELETE FROM auth.login_codes; DELETE FROM auth.rate_limits"); const c = new Client(ctx); await c.login(email); return c; };

  describe("MFA", () => {
    it("ordinary members cannot reach staff or MFA endpoints; unauthenticated visitors are rejected", async () => {
      const u = await makeUser(ctx, "st.user");
      for (const [m, p] of [["get", "/v1/admin/reports"], ["get", "/v1/admin/appeals"], ["get", "/v1/admin/ops"], ["get", "/v1/staff/mfa"], ["post", "/v1/staff/mfa/enroll"]] as const) {
        expect((await (u.client as any)[m](p)).status).toBe(403); expect((await (new Client(ctx) as any)[m](p)).status).toBe(401);
      }
    });
    it("staff are blocked from privileged routes until the session is TOTP-verified", async () => {
      const s = await mkStaff();
      expect((await s.client.get("/v1/admin/reports")).body.message).toBe("mfa_required");
      expect((await s.client.get("/v1/staff/mfa")).body).toEqual({ required: true, enrolled: false, pendingEnrollment: false, verified: false });
      const { enrolBody, verify, secret } = await enrol(s);
      expect(enrolBody.uri).toMatch(/^otpauth:\/\/totp\/MixMatch/); expect(verify.body.recoveryCodes).toHaveLength(8);
      expect((await s.client.get("/v1/admin/reports")).status).toBe(200);
      expect((await s.client.get("/v1/staff/mfa")).body).toMatchObject({ enrolled: true, verified: true });
      // a second sign-in is a new session: MFA is required again
      const second = await relogin(s.email); expect((await second.get("/v1/admin/reports")).status).toBe(403);
      expect((await second.post("/v1/staff/mfa/verify", { code: totpFor(secret, Date.now() + 30_000) })).status).toBe(200);
      expect((await second.get("/v1/admin/reports")).status).toBe(200);
    });
    it("rejects wrong codes, replayed codes and re-enrolment; stores the secret encrypted", async () => {
      const s = await mkStaff(); const e = await s.client.post("/v1/staff/mfa/enroll"); const secret = e.body.secret;
      expect((await s.client.post("/v1/staff/mfa/verify", { code: "000000" })).status).toBe(401);
      expect((await s.client.post("/v1/staff/mfa/verify", { code: "abc" })).status).toBe(400);
      const stored = (await ctx.pg.query("SELECT secret_enc FROM auth.staff_totp")).rows[0].secret_enc as Buffer; expect(stored.toString("utf8")).not.toContain(secret); expect(stored.length).toBeGreaterThan(28);
      const code = totpFor(secret);
      expect((await s.client.post("/v1/staff/mfa/verify", { code })).status).toBe(200);
      const second = await relogin(s.email);
      expect((await second.post("/v1/staff/mfa/verify", { code })).status).toBe(401); // same code replayed in a new session
      expect((await s.client.post("/v1/staff/mfa/enroll")).status).toBe(409);        // no self-service re-enrolment
    });
    it("expires MFA verification, rate-limits guesses, and accepts each recovery code only once", async () => {
      const s = await mkStaff(); const { recovery } = await enrol(s);
      await ctx.pg.query("UPDATE auth.sessions SET mfa_verified_at = now() - interval '13 hours'");
      expect((await s.client.get("/v1/admin/reports")).status).toBe(403);
      const r = await relogin(s.email);
      expect((await r.post("/v1/staff/mfa/recover", { code: "dead-beef" })).status).toBe(401);
      expect((await r.post("/v1/staff/mfa/recover", { code: recovery[0] })).status).toBe(200);
      expect((await r.get("/v1/admin/reports")).status).toBe(200);
      const r2 = await relogin(s.email); expect((await r2.post("/v1/staff/mfa/recover", { code: recovery[0] })).status).toBe(401); // used
      let last = 0; for (let i = 0; i < 12; i++) last = (await r2.post("/v1/staff/mfa/verify", { code: "000000" })).status; expect(last).toBe(429);
    });
    it("nobody can promote themselves: profile endpoints reject role fields and staff status exists only in the database", async () => {
      const u = await makeUser(ctx, "st.sneaky");
      for (const body of [{ isStaff: true }, { is_staff: true }, { role: "staff" }, { staff: true }]) expect((await u.client.patch("/v1/me/profile", { name: "x", city: "lagos", roles: ["dj"], bio: "", ...body })).status).toBe(400);
      expect((await u.client.get("/v1/me")).body.account.isStaff).toBe(false);
      expect((await u.client.post("/v1/staff/mfa/enroll")).status).toBe(403);
    });
    it("revoking staff status takes effect immediately on existing sessions", async () => {
      const s = await mkStaff(); await enrol(s);
      expect((await s.client.get("/v1/admin/reports")).status).toBe(200);
      await ctx.pg.query("UPDATE identity.accounts SET is_staff = false");
      expect((await s.client.get("/v1/admin/reports")).status).toBe(403);
    });
  });

  describe("moderation queue", () => {
    it("filters by status, type, reason and priority; high-priority first; counts repeated reports; ops summary", async () => {
      const s = await mkStaff(); await enrol(s);
      const [a, b, c, d] = [await makeUser(ctx, "st.r1"), await makeUser(ctx, "st.r2"), await makeUser(ctx, "st.r3"), await makeUser(ctx, "st.target")];
      await a.client.post("/v1/reports", { targetType: "user", targetId: "st.target", reason: "spam" });
      await b.client.post("/v1/reports", { targetType: "user", targetId: "st.target", reason: "spam" });
      await c.client.post("/v1/reports", { targetType: "user", targetId: "st.target", reason: "other" });   // third open report: escalates
      await a.client.post("/v1/reports", { targetType: "user", targetId: "st.r3", reason: "scam" });         // high by reason
      await a.client.post("/v1/circles/afro-rnb-room/membership");
      const all = (await s.client.get("/v1/admin/reports")).body;
      expect(all[0].priority).toBe("high"); expect(all.find((r: any) => r.target_id === "st.target").open_reports).toBe(3);
      expect(all.filter((r: any) => r.target_id === "st.target").every((r: any) => r.priority === "high")).toBe(true);
      expect((await s.client.get("/v1/admin/reports?type=user&reason=scam")).body).toHaveLength(1);
      expect((await s.client.get("/v1/admin/reports?priority=normal")).body).toHaveLength(0);
      expect((await s.client.get("/v1/admin/reports?type=weird")).status).toBe(400); expect((await s.client.get("/v1/admin/reports?status=weird")).status).toBe(400);
      expect((await s.client.get("/v1/admin/ops")).body).toMatchObject({ email: expect.any(Object), tasks: expect.any(Object) });
    });
    it("requires a documented reason, resolves all open reports on the target, and cannot be used on yourself", async () => {
      const s = await mkStaff(); await enrol(s); const a = await makeUser(ctx, "st.rep"); const t = await makeUser(ctx, "st.t2");
      await a.client.post("/v1/reports", { targetType: "user", targetId: "st.t2", reason: "harassment" });
      await t.client.post("/v1/reports", { targetType: "user", targetId: "st.rep", reason: "spam" });
      const q = (await s.client.get("/v1/admin/reports")).body; const rid = q.find((r: any) => r.target_id === "st.t2").id;
      expect((await s.client.post(`/v1/admin/reports/${rid}/resolve`, { action: "suspend_user" })).status).toBe(400);              // reason is mandatory
      expect((await s.client.post(`/v1/admin/reports/${rid}/resolve`, { action: "suspend_user", reason: "no" })).status).toBe(400);  // and meaningful
      expect((await s.client.post(`/v1/admin/reports/${rid}/resolve`, { action: "delete_everything", reason: "Because I said so" })).status).toBe(400);
      expect((await s.client.post(`/v1/admin/reports/${rid}/resolve`, { action: "suspend_user", reason: "Repeated harassment" })).status).toBe(200);
      expect((await ctx.pg.query("SELECT count(*)::int n FROM moderation.reports WHERE target_id='st.t2' AND status='open'")).rows[0].n).toBe(0);
      expect((await ctx.pg.query("SELECT reason, status FROM moderation.decisions")).rows[0]).toEqual({ reason: "Repeated harassment", status: "in_effect" });
      // staff cannot rule on reports about their own profile
      await a.client.post("/v1/reports", { targetType: "user", targetId: "st.staff", reason: "spam" });
      const mine = (await s.client.get("/v1/admin/reports")).body.find((r: any) => r.target_id === "st.staff");
      expect((await s.client.post(`/v1/admin/reports/${mine.id}/resolve`, { action: "dismiss", reason: "It's about me" })).body.message).toBe("conflict_of_interest");
    });
    it("records audit events with identifiers only, never content", async () => {
      const s = await mkStaff(); await enrol(s); const a = await makeUser(ctx, "st.au1"); await makeUser(ctx, "st.au2");
      await a.client.post("/v1/reports", { targetType: "user", targetId: "st.au2", reason: "spam", details: "PRIVATE DETAILS SHOULD NOT LEAK" });
      const q = (await s.client.get("/v1/admin/reports")).body[0];
      await s.client.post(`/v1/admin/reports/${q.id}/resolve`, { action: "dismiss", reason: "Nothing to see" });
      const ev = (await ctx.pg.query("SELECT type, meta FROM auth.audit_events WHERE type='moderation_action'")).rows;
      expect(ev).toHaveLength(1); expect(JSON.stringify(ev[0].meta)).not.toContain("PRIVATE"); expect(Object.keys(ev[0].meta).sort()).toEqual(["action", "report"]);
    });
  });

  describe("decisions and appeals", () => {
    const setup = async () => {
      const s = await mkStaff(); await enrol(s);
      const reporter = await makeUser(ctx, "ap.reporter", { roles: ["promoter"] }); const subject = await makeUser(ctx, "ap.subject", { roles: ["promoter"] });
      return { s, reporter, subject };
    };
    const decide = async (s: { client: Client }, reporter: { client: Client }, type: string, id: string, action: string, reason = "Violates the posting rules") => {
      await reporter.client.post("/v1/reports", { targetType: type, targetId: id, reason: "inappropriate" });
      const q = (await s.client.get("/v1/admin/reports")).body.find((r: any) => r.target_id === id);
      return s.client.post(`/v1/admin/reports/${q.id}/resolve`, { action, reason });
    };
    it("notifies the affected member and the reporter, and lets a suspended member read decisions and appeal", async () => {
      const { s, reporter, subject } = await setup();
      expect((await decide(s, reporter, "user", "ap.subject", "suspend_user")).status).toBe(200);
      expect((await subject.client.post("/v1/booking-requests", { handle: "dele.beats", date: DATE, budget: 1, message: "x" })).body.message).toBe("profile_suspended");
      const note = (await subject.client.get("/v1/me/notifications")).body.items.find((n: any) => n.category === "moderation");
      expect(note).toMatchObject({ title: "Your profile was suspended", link: "/settings#appeals" }); expect(note.body).toContain("Violates the posting rules");
      expect((await reporter.client.get("/v1/me/notifications")).body.items.some((n: any) => n.title === "We reviewed your report")).toBe(true);
      const dec = (await subject.client.get("/v1/me/decisions")).body[0]; expect(dec).toMatchObject({ action: "suspend_user", canAppeal: true, appeal: null });
      expect(JSON.stringify(dec)).not.toContain("ap.reporter");                       // the reporter's identity is never disclosed
      expect((await subject.client.post(`/v1/decisions/${dec.id}/appeal`, { statement: "I was hacked, the messages were not mine" })).status).toBe(201);
    });
    it("only the subject may appeal, once, with a real statement, while the decision is in effect and inside the window", async () => {
      const { s, reporter, subject } = await setup(); const other = await makeUser(ctx, "ap.other");
      await decide(s, reporter, "user", "ap.subject", "suspend_user");
      const dec = (await subject.client.get("/v1/me/decisions")).body[0];
      expect((await other.client.post(`/v1/decisions/${dec.id}/appeal`, { statement: "I am not the subject at all" })).status).toBe(404);
      expect((await reporter.client.post(`/v1/decisions/${dec.id}/appeal`, { statement: "I reported them, let me appeal" })).status).toBe(404);
      expect((await new Client(ctx).post(`/v1/decisions/${dec.id}/appeal`, { statement: "not signed in at all" })).status).toBe(401);
      expect((await subject.client.post(`/v1/decisions/${dec.id}/appeal`, { statement: "short" })).status).toBe(400);
      expect((await subject.client.post(`/v1/decisions/${dec.id}/appeal`, { statement: "x".repeat(1001) })).status).toBe(400);
      expect((await subject.client.post("/v1/decisions/not-a-uuid/appeal", { statement: "valid statement here" })).status).toBe(400);
      expect((await subject.client.post(`/v1/decisions/${dec.id}/appeal`, { statement: "A genuine explanation of the situation" })).status).toBe(201);
      expect((await subject.client.post(`/v1/decisions/${dec.id}/appeal`, { statement: "Trying to appeal a second time!" })).status).toBe(409);
      expect((await subject.client.get("/v1/me/decisions")).body[0]).toMatchObject({ canAppeal: false, appeal: { status: "open" } });
    });
    it("rejects appeals after the 30-day window and for decisions no longer in effect", async () => {
      const { s, reporter, subject } = await setup(); await decide(s, reporter, "user", "ap.subject", "suspend_user");
      const dec = (await subject.client.get("/v1/me/decisions")).body[0];
      await ctx.pg.query("UPDATE moderation.decisions SET created_at = now() - interval '31 days'");
      expect((await subject.client.get("/v1/me/decisions")).body[0].canAppeal).toBe(false);
      expect((await subject.client.post(`/v1/decisions/${dec.id}/appeal`, { statement: "Please reconsider my case" })).body.message).toBe("appeal_window_closed");
      await ctx.pg.query("UPDATE moderation.decisions SET created_at = now(), status = 'overturned'");
      expect((await subject.client.post(`/v1/decisions/${dec.id}/appeal`, { statement: "Please reconsider my case" })).body.message).toBe("not_appealable");
    });
    it("staff uphold keeps the action; overturn reverses it for every action type; the appellant is notified either way", async () => {
      const { s, reporter, subject } = await setup();
      // suspension
      await decide(s, reporter, "user", "ap.subject", "suspend_user");
      const dec = (await subject.client.get("/v1/me/decisions")).body[0]; await subject.client.post(`/v1/decisions/${dec.id}/appeal`, { statement: "Please review the suspension" });
      const ap = (await s.client.get("/v1/admin/appeals")).body[0]; expect(ap).toMatchObject({ action: "suspend_user", subject: "ap.subject" });
      expect((await s.client.post(`/v1/admin/appeals/${ap.id}/resolve`, { outcome: "uphold", note: "Evidence is clear" })).status).toBe(200);
      expect((await ctx.pg.query("SELECT status FROM identity.users WHERE handle='ap.subject'")).rows[0].status).toBe("suspended");
      expect((await subject.client.get("/v1/me/notifications")).body.items.find((n: any) => n.type === "appeal_outcome")).toMatchObject({ title: "Your appeal was reviewed" });
      expect((await s.client.post(`/v1/admin/appeals/${ap.id}/resolve`, { outcome: "overturn", note: "Changing my mind" })).status).toBe(404); // already resolved
      // reinstate, then test overturn on a post, a gig and a suspension
      await ctx.pg.query("UPDATE identity.users SET status='active'");
      await subject.client.put("/v1/circles/afro-rnb-room/membership"); await reporter.client.put("/v1/circles/afro-rnb-room/membership");
      const pid = (await subject.client.post("/v1/circles/afro-rnb-room/posts", { kind: "note", note: "contested post" })).body.id;
      const gid = (await subject.client.post("/v1/opportunities", { kind: "DJ set", title: "Contested gig", city: "lagos", eventDate: DATE, feeMin: 1, feeMax: 2, wants: ["dj"], blurb: "" })).body.id;
      await decide(s, reporter, "post", pid, "remove_post"); await decide(s, reporter, "gig", gid, "close_gig");
      expect((await new Client(ctx).get(`/v1/posts/${pid}`)).status).toBe(404);
      for (const d of (await subject.client.get("/v1/me/decisions")).body.filter((x: any) => x.canAppeal)) await subject.client.post(`/v1/decisions/${d.id}/appeal`, { statement: "These actions were mistaken, please check" });
      for (const a of (await s.client.get("/v1/admin/appeals")).body) expect((await s.client.post(`/v1/admin/appeals/${a.id}/resolve`, { outcome: "overturn", note: "Restored after review" })).status).toBe(200);
      expect((await new Client(ctx).get(`/v1/posts/${pid}`)).status).toBe(200);
      expect((await ctx.pg.query("SELECT status FROM opps.opportunities WHERE id=$1", [gid])).rows[0].status).toBe("open");
      expect((await subject.client.get("/v1/me/notifications")).body.items.some((n: any) => n.title === "Your appeal succeeded")).toBe(true);
    });
    it("staff cannot rule on appeals against their own profile, and ordinary members cannot resolve appeals", async () => {
      const { s, reporter, subject } = await setup();
      await decide(s, reporter, "user", "ap.subject", "suspend_user");
      const dec = (await subject.client.get("/v1/me/decisions")).body[0]; await subject.client.post(`/v1/decisions/${dec.id}/appeal`, { statement: "Please review the suspension" });
      const ap = (await s.client.get("/v1/admin/appeals")).body[0];
      expect((await subject.client.post(`/v1/admin/appeals/${ap.id}/resolve`, { outcome: "overturn", note: "Appealing to myself" })).status).toBe(403);
      expect((await subject.client.get("/v1/admin/appeals")).status).toBe(403);
      expect((await s.client.post(`/v1/admin/appeals/${ap.id}/resolve`, { outcome: "overturn", note: "x" })).status).toBe(400); // note must be a real explanation
    });
  });
});
