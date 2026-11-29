import { expect, test } from "@playwright/test";
import { createAccount, db, newUserContext } from "./helpers";

const O = { origin: "http://localhost:3100" };
const FUTURE = new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10);

// Journey E: every attempt below must be denied, and no response may contain the other member's private data.
test("Journey E: cross-account, non-member, non-staff and blocked access attempts are all denied without leaking data", async ({ browser }) => {
  test.setTimeout(180_000);
  const victim = await newUserContext(browser); const attacker = await newUserContext(browser); const member = await newUserContext(browser);
  await createAccount(victim.page, "je.victim@example.com", { handle: "je.victim", name: "Vic Victim", roles: ["DJ"] });
  await createAccount(attacker.page, "je.attacker@example.com", { handle: "je.attacker", name: "Eve Attacker", roles: ["Promoter"] });
  await createAccount(member.page, "je.member@example.com", { handle: "je.member", name: "Mo Member", roles: ["Producer"] });
  const v = victim.page.request, a = attacker.page.request;
  const j = async (r: any) => ({ status: r.status(), text: await r.text() });

  // seed the victim's private records through the API
  const vp = await victim.page.evaluate(async (d) => {
    const post = (p: string, b: any) => fetch("/api" + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());
    const g = await post("/v1/opportunities", { kind: "DJ set", title: "Victim's gig", city: "lagos", eventDate: d, feeMin: 1, feeMax: 2, wants: ["promoter"], blurb: "SECRET-GIG-DETAILS" });
    await fetch("/api/v1/me/profile", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Vic Victim", city: "lagos", roles: ["dj"], bio: "", available: true, discoverable: true, allowMessages: true }) });
    return g;
  }, FUTURE);
  const gigId = vp.id as string;
  const appId = (await member.page.evaluate(async (g) => { const r = await fetch(`/api/v1/opportunities/${g}/applications`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ note: "MEMBER-SECRET-NOTE" }) }); return r.json(); }, gigId)).id;
  // member -> victim booking and message
  const bookingId = (await member.page.evaluate(async (d) => (await (await fetch("/api/v1/booking-requests", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle: "je.victim", date: d, budget: 5, message: "BOOKING-SECRET-TEXT" }) })).json()), FUTURE)).id;
  const convId = (await member.page.evaluate(async () => { const c = await (await fetch("/api/v1/conversations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle: "je.victim" }) })).json(); await fetch(`/api/v1/conversations/${c.id}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: "MESSAGE-SECRET-TEXT" }) }); return c; })).id;

  const denied: [string, any][] = [
    ["booking respond (not recipient)", await j(await a.post(`/api/v1/booking-requests/${bookingId}/respond`, { data: { action: "accept" }, headers: O }))],
    ["booking cancel (not requester)", await j(await a.post(`/api/v1/booking-requests/${bookingId}/cancel`, { headers: O }))],
    ["applicants of someone else's gig", await j(await a.get(`/api/v1/opportunities/${gigId}/applications`))],
    ["change status of someone else's application", await j(await a.post(`/api/v1/applications/${appId}/status`, { data: { status: "accepted" }, headers: O }))],
    ["withdraw someone else's application", await j(await a.post(`/api/v1/applications/${appId}/withdraw`, { headers: O }))],
    ["close someone else's gig", await j(await a.post(`/api/v1/opportunities/${gigId}/status`, { data: { status: "closed" }, headers: O }))],
    ["read someone else's conversation", await j(await a.get(`/api/v1/conversations/${convId}`))],
    ["send into someone else's conversation", await j(await a.post(`/api/v1/conversations/${convId}/messages`, { data: { body: "hi" }, headers: O }))],
    ["staff queue", await j(await a.get("/api/v1/admin/reports"))],
    ["staff appeals", await j(await a.get("/api/v1/admin/appeals"))],
    ["staff resolve", await j(await a.post("/api/v1/admin/reports/00000000-0000-4000-8000-000000000000/resolve", { data: { action: "dismiss", reason: "I am staff now" }, headers: O }))],
    ["self-promotion via profile", await j(await a.patch("/api/v1/me/profile", { data: { name: "x", city: "lagos", roles: ["dj"], bio: "", isStaff: true }, headers: O }))],
    ["change another member's handle", await j(await a.patch("/api/v1/me/profile", { data: { name: "x", city: "lagos", roles: ["dj"], bio: "", handle: "je.victim" }, headers: O }))],
    ["delete without confirmation", await j(await a.delete("/api/v1/me", { data: { confirm: "je.victim" }, headers: O }))],
    ["appeal someone else's decision", await j(await a.post("/api/v1/decisions/00000000-0000-4000-8000-000000000000/appeal", { data: { statement: "not mine to appeal" }, headers: O }))],
  ];
  for (const [what, r] of denied) { expect([400, 401, 403, 404], `${what} -> ${r.status}`).toContain(r.status); for (const secret of ["SECRET-GIG", "MEMBER-SECRET", "BOOKING-SECRET", "MESSAGE-SECRET", "je.victim@example.com"]) expect(r.text, `${what} leaked ${secret}`).not.toContain(secret); }
  expect((await attacker.page.request.get("/api/v1/me/export").then(j)).text).not.toMatch(/SECRET|je\.victim@/); // exports only the caller's own data
  expect((await a.get("/api/v1/me")).ok()).toBe(true); const me = await (await a.get("/api/v1/me")).json(); expect(me.profile.handle).toBe("je.attacker"); expect(me.account.isStaff).toBe(false);
  expect((await attacker.page.request.get("/api/v1/me/booking-requests?box=received")).status()).toBe(404);

  // UI: a normal account sees no staff console and cannot open another member's records
  await attacker.page.goto("/admin/reports"); await expect(attacker.page.getByText("That page isn't here.")).toBeVisible();
  await attacker.page.goto(`/messages/${convId}`); await expect(attacker.page.getByText("That page isn't here.")).toBeVisible();

  // private Circle: outsiders get nothing, not even through direct ids, saves, reports or Mix Drop
  await member.page.goto("/circles/mix-feedback"); await member.page.getByRole("button", { name: "Join Circle" }).click(); await expect(member.page.getByRole("button", { name: /Joined/ })).toBeVisible();
  await expect(member.page.getByText("Share a drop")).toBeVisible(); // composer appears once the join has refreshed the page
  if (!(await member.page.getByLabel("What are you sharing?").isVisible())) await member.page.getByText("Share a drop").click();
  await member.page.getByLabel("What are you sharing?").selectOption("note");
  await member.page.getByLabel("What's on your mind?").fill("PRIVATE-CIRCLE-SECRET unreleased mix");
  await member.page.getByRole("button", { name: "Share with the Circle" }).click(); await expect(member.page.getByText("PRIVATE-CIRCLE-SECRET")).toBeVisible();
  const pid = (await (await member.page.request.get("/api/v1/circles/mix-feedback/posts")).json()).items[0].id;
  await attacker.page.goto("/circles/mix-feedback"); await expect(attacker.page.getByText("Members only").first()).toBeVisible(); await expect(attacker.page.getByText("PRIVATE-CIRCLE-SECRET")).toHaveCount(0);
  await attacker.page.goto(`/posts/${pid}`); await expect(attacker.page.getByText("That page isn't here.")).toBeVisible();
  for (const [what, r] of [["feed", await j(await a.get("/api/v1/circles/mix-feedback/posts"))], ["detail", await j(await a.get(`/api/v1/posts/${pid}`))], ["save", await j(await a.put(`/api/v1/drops/${pid}/save`, { headers: O }))], ["report", await j(await a.post("/api/v1/reports", { data: { targetType: "post", targetId: pid, reason: "spam" }, headers: O }))], ["drops list", await j(await a.get("/api/v1/drops"))], ["circle", await j(await a.get("/api/v1/circles/mix-feedback"))], ["anonymous feed", await j(await (await browser.newContext()).request.get("http://localhost:3100/api/v1/circles/mix-feedback/posts"))]] as [string, any][]) expect(r.text, `${what} leaked`).not.toContain("PRIVATE-CIRCLE-SECRET");
  expect((await a.get("/api/v1/circles/mix-feedback/posts")).status()).toBe(403);
  expect((await a.post("/api/v1/circles/mix-feedback/posts", { data: { kind: "note", note: "sneak" }, headers: O })).status()).toBe(403);

  // blocking and discoverability cannot be bypassed
  await victim.page.evaluate(async () => { await fetch("/api/v1/people/je.attacker/block", { method: "PUT" }); });
  for (const [what, r] of [["profile", await a.get("/api/v1/people/je.victim")], ["follow", await a.put("/api/v1/people/je.victim/follow", { headers: O })], ["message", await a.post("/api/v1/conversations", { data: { handle: "je.victim" }, headers: O })], ["booking", await a.post("/api/v1/booking-requests", { data: { handle: "je.victim", date: FUTURE, budget: 1, message: "x" }, headers: O })]] as [string, any][]) expect(r.status(), `${what} not blocked`).toBe(404);
  const list = await (await a.get("/api/v1/people")).json(); expect(list.map((p: any) => p.handle)).not.toContain("je.victim");
  await victim.page.evaluate(async () => { await fetch("/api/v1/people/je.attacker/block", { method: "DELETE" }); await fetch("/api/v1/me/profile", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Vic Victim", city: "lagos", roles: ["dj"], bio: "", available: true, discoverable: false, allowMessages: true }) }); });
  expect((await (await a.get("/api/v1/people")).json()).map((p: any) => p.handle)).not.toContain("je.victim");
  expect((await attacker.page.request.get("/api/v1/discover").then((r) => r.json())).map((x: any) => x.person.handle)).not.toContain("je.victim");
  for (const x of [victim, attacker, member]) await x.ctx.close();
});
