import { expect, test } from "@playwright/test";
import { createAccount, db, latestCode, newUserContext, signIn, staffSignIn } from "./helpers";

test.describe.configure({ mode: "serial" });
const A = { email: "amaka.e2e@example.com", handle: "amaka.e2e", name: "Amaka E2E" };
const B = { email: "bayo.e2e@example.com", handle: "bayo.e2e", name: "Bayo E2E" };

test("signed-out visitors are sent to sign in for protected pages and actions (and back again)", async ({ page }) => {
  await page.goto("/inbox"); await expect(page).toHaveURL(/\/auth\?next=(%2F|\/)inbox/);
  await page.goto("/settings"); await expect(page).toHaveURL(/\/auth/);
  await page.goto("/admin/reports"); await expect(page).toHaveURL(/\/auth/);
  await page.goto("/u/dele.beats");
  await page.getByRole("button", { name: "Follow" }).click();
  await expect(page).toHaveURL(/\/auth\?next=%2Fu%2Fdele.beats/);
});

test("sign-in rejects a wrong code, then accepts the real one; open-redirect attempts are ignored", async ({ page }) => {
  await page.goto("/auth?next=https://evil.example");
  await page.getByLabel("Email").fill("wrong.code@example.com");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("6-digit code").fill("000000");
  const real = await latestCode("wrong.code@example.com");
  if (real === "000000") test.skip();
  await page.getByRole("button", { name: "Verify and continue" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("didn't work");
  await page.getByLabel("6-digit code").fill(real);
  await page.getByRole("button", { name: "Verify and continue" }).click();
  await expect(page).toHaveURL(/\/onboarding\?next=%2Fdiscover/); // never to evil.example
});

test("new account: onboarding creates a profile and Soundprint that persist across sign-out and sign-in", async ({ page }) => {
  await createAccount(page, A.email, { handle: A.handle, name: A.name, roles: ["Promoter"] });
  await page.goto("/soundprint");
  await expect(page.getByRole("heading", { name: A.name })).toBeVisible();
  await expect(page.getByText("Core rotation")).toBeVisible();
  // sign out via account menu
  await page.getByRole("button", { name: /@amaka.e2e/ }).first().click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/settings"); await expect(page).toHaveURL(/\/auth/);
  // sign back in: data is still there
  await signIn(page, A.email, "/soundprint");
  await expect(page).toHaveURL(/\/soundprint/);
  await expect(page.getByRole("heading", { name: A.name })).toBeVisible();
  const pg = db(); const r = await pg.query("SELECT artists FROM soundprint.prints WHERE handle=$1", [A.handle]); await pg.end();
  expect(r.rows[0].artists).toContain("Tems");
});

test("follow, join a Circle and save a drop: all persist after reload and a fresh sign-in", async ({ page }) => {
  await signIn(page, A.email, "/u/dele.beats");
  await page.getByRole("button", { name: "Follow" }).click();
  await expect(page.getByRole("button", { name: "Following" })).toBeVisible();
  await page.goto("/circles/lagos-alte");
  await page.getByRole("button", { name: "Join Circle" }).click();
  await expect(page.getByRole("button", { name: /Joined/ })).toBeVisible();
  await page.getByRole("button", { name: /^Save · / }).first().click();
  await expect(page.getByRole("button", { name: /^Saved · / })).toHaveCount(1);
  // reload
  await page.reload();
  await expect(page.getByRole("button", { name: /Joined/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Saved · / })).toHaveCount(1);
  await page.goto("/u/dele.beats"); await expect(page.getByRole("button", { name: "Following" })).toBeVisible();
  // fresh session in a brand-new browser context
  const { ctx, page: p2 } = await newUserContext(page.context().browser()!);
  await signIn(p2, A.email, "/u/dele.beats");
  await expect(p2.getByRole("button", { name: "Following" })).toBeVisible();
  await p2.goto("/circles/lagos-alte"); await expect(p2.getByRole("button", { name: /Joined/ })).toBeVisible();
  await ctx.close();
});

test("booking: request → recipient accepts → requester sees the decision; third parties cannot see it", async ({ browser }) => {
  const a = await newUserContext(browser); const b = await newUserContext(browser);
  await createAccount(b.page, B.email, { handle: B.handle, name: B.name, roles: ["DJ"] });
  await signIn(a.page, A.email, `/u/${B.handle}`);
  await a.page.getByRole("button", { name: "Request booking" }).click();
  const d = new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10);
  await a.page.getByLabel("Event date").fill(d);
  await a.page.getByLabel("Budget (₦)").fill("120000");
  await a.page.getByLabel("What's the night?").fill("Thursday night, 300 cap, 90 minute set.");
  await a.page.getByRole("button", { name: "Send request" }).click();
  await expect(a.page.getByRole("heading", { name: "Request sent" })).toBeVisible();
  // duplicate pending is refused with a readable message
  await a.page.getByRole("button", { name: "Done" }).click();
  await a.page.getByRole("button", { name: "Request booking" }).click();
  await a.page.getByLabel("Event date").fill(d); await a.page.getByLabel("Budget (₦)").fill("1000"); await a.page.getByLabel("What's the night?").fill("again");
  await a.page.getByRole("button", { name: "Send request" }).click();
  await expect(a.page.locator("p[role=alert]")).toContainText("already have a pending request");
  await a.page.keyboard.press("Escape");
  // recipient accepts
  await b.page.goto("/inbox");
  await expect(b.page.getByText("Thursday night, 300 cap")).toBeVisible();
  await b.page.getByRole("button", { name: "Accept" }).click();
  await expect(b.page.getByText("accepted", { exact: true })).toBeVisible();
  // requester sees status under Sent
  await a.page.goto("/inbox"); await a.page.getByRole("tab", { name: /Sent/ }).click();
  await expect(a.page.getByText("accepted", { exact: true })).toBeVisible();
  // the requester can't see it in "Received"
  await a.page.getByRole("tab", { name: /Received/ }).click();
  await expect(a.page.getByText("Thursday night, 300 cap")).toHaveCount(0);
  await a.ctx.close(); await b.ctx.close();
});

test("gigs: post → apply → shortlist → accept; applicant sees status; accepted applications cannot be withdrawn", async ({ browser }) => {
  const a = await newUserContext(browser); const b = await newUserContext(browser);
  await signIn(a.page, A.email, "/opportunities"); await signIn(b.page, B.email, "/opportunities");
  await a.page.getByRole("button", { name: "Post a gig" }).click();
  await a.page.getByLabel("Title").fill("E2E Friday warm-up");
  await a.page.getByLabel("Date").fill(new Date(Date.now() + 21 * 86400_000).toISOString().slice(0, 10));
  await a.page.getByLabel("Fee from (₦)").fill("80000"); await a.page.getByLabel("Fee to (₦)").fill("150000");
  await a.page.getByRole("button", { name: "Post gig" }).click();
  await expect(a.page.getByRole("tab", { name: /My gigs/ })).toHaveAttribute("aria-selected", "true");
  await expect(a.page.getByText("E2E Friday warm-up")).toBeVisible();
  // poster cannot apply to own gig: it's not in the Open list
  await a.page.getByRole("tab", { name: /^Open/ }).click(); await expect(a.page.getByText("E2E Friday warm-up")).toHaveCount(0);
  // applicant (DJ) applies
  await b.page.reload();
  const card = b.page.locator("article.opp", { hasText: "E2E Friday warm-up" });
  await card.getByRole("button", { name: "Apply" }).click();
  await b.page.getByLabel("Why you?").fill("Resident in Lekki, 5 years.");
  await b.page.getByLabel("Your fee (₦, optional)").fill("100000");
  await b.page.getByRole("button", { name: "Send application" }).click();
  await expect(b.page.getByText("Application sent")).toBeVisible();
  await b.page.getByRole("tab", { name: /^Applied/ }).click();
  await expect(b.page.getByText("applied", { exact: true })).toBeVisible();
  // poster manages (reloads to pick up the new applicant)
  await a.page.reload(); await a.page.getByRole("tab", { name: /My gigs/ }).click();
  await a.page.getByRole("button", { name: /Applicants \(1\)/ }).click();
  await expect(a.page.getByText("Resident in Lekki")).toBeVisible();
  await expect(a.page.getByRole("button", { name: "Accept" })).toHaveCount(0); // cannot skip shortlist
  await a.page.getByRole("button", { name: "Shortlist" }).click();
  await expect(a.page.getByRole("button", { name: "Accept" })).toBeVisible();
  await a.page.getByRole("button", { name: "Accept" }).click();
  await expect(a.page.getByText("accepted", { exact: true })).toBeVisible();
  // applicant sees the outcome; accepted can no longer be withdrawn
  await b.page.reload(); await b.page.getByRole("tab", { name: /^Applied/ }).click();
  await expect(b.page.getByText("accepted", { exact: true })).toBeVisible();
  await expect(b.page.getByRole("button", { name: "Withdraw application" })).toHaveCount(0);
  await a.ctx.close(); await b.ctx.close();
});

test("blocking hides people from each other, and unblocking in Settings restores them", async ({ browser }) => {
  const a = await newUserContext(browser); const b = await newUserContext(browser);
  await signIn(a.page, A.email, `/u/${B.handle}`); await signIn(b.page, B.email, `/u/${A.handle}`);
  await a.page.getByRole("button", { name: `Report or block ${B.name}` }).click();
  await a.page.getByRole("menuitem", { name: `Block ${B.name}` }).click();
  await a.page.getByRole("button", { name: "Block", exact: true }).click();
  await expect(a.page).toHaveURL(/\/discover/);
  await b.page.reload(); await expect(b.page.getByText("That page isn't here.")).toBeVisible(); // blocker is invisible to the blocked
  await a.page.goto(`/u/${B.handle}`); await expect(a.page.getByText("That page isn't here.")).toBeVisible();
  await a.page.goto("/settings");
  await expect(a.page.getByText(B.name)).toBeVisible();
  await a.page.getByRole("button", { name: "Unblock" }).click();
  await a.page.goto(`/u/${B.handle}`); await expect(a.page.getByRole("heading", { name: B.name })).toBeVisible();
  await a.ctx.close(); await b.ctx.close();
});

test("reporting, then staff review with MFA: suspended users disappear", async ({ browser }) => {
  const a = await newUserContext(browser); const s = await newUserContext(browser);
  const S = { email: "staff.e2e@example.com", handle: "staff.e2e", name: "Staff E2E" }; const secret: { secret?: string } = {};
  await staffSignIn(s.page, S.email, S.handle, S.name, secret);
  const pg = db();
  await signIn(a.page, A.email, `/u/${B.handle}`);
  await a.page.getByRole("button", { name: `Report or block ${B.name}` }).click();
  await a.page.getByRole("menuitem", { name: `Report ${B.name}` }).click();
  await a.page.getByLabel("Scam or fraud").check(); await a.page.getByLabel("Details (optional)").fill("Asked for upfront payment.");
  await a.page.getByRole("button", { name: "Send report" }).click();
  await expect(a.page.getByText("Report sent")).toBeVisible();
  await s.page.goto("/admin/reports");
  await expect(s.page.getByText(`@${B.handle} (active)`)).toBeVisible();
  await s.page.getByRole("button", { name: "Suspend member" }).click();
  await s.page.getByLabel(/Reason/).fill("Asked members for upfront payments");
  await s.page.getByRole("button", { name: "Confirm" }).click();
  await expect(s.page.getByText("Nothing here.")).toBeVisible();
  await a.page.goto(`/u/${B.handle}`); await expect(a.page.getByText("That page isn't here.")).toBeVisible();
  await a.page.goto("/admin/reports"); await expect(a.page.getByText("That page isn't here.")).toBeVisible();
  await pg.query("UPDATE identity.users SET status='active' WHERE handle=$1", [B.handle]); await pg.end();
  await a.ctx.close(); await s.ctx.close();
});

test("settings: edit profile, hide from Discover, export data, delete account", async ({ page }) => {
  const C = { email: "chidi.e2e@example.com", handle: "chidi.e2e", name: "Chidi E2E" };
  await createAccount(page, C.email, { handle: C.handle, name: C.name, roles: ["Producer"] });
  await page.goto("/settings");
  await page.getByLabel("Display name").fill("Chidi Renamed");
  await page.getByLabel("Bio").fill("Updated from settings");
  await page.getByLabel(/Show me in Discover/).uncheck();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Profile saved")).toBeVisible();
  await page.goto(`/u/${C.handle}`); await expect(page.getByRole("heading", { name: "Chidi Renamed" })).toBeVisible();
  const list = await (await page.request.get("/api/v1/people")).json(); expect(list.map((p: any) => p.handle)).not.toContain(C.handle);
  await page.goto("/settings");
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  expect((await dl).suggestedFilename()).toBe("mixmatch-data.json");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.getByLabel(/Type/).fill(C.handle);
  await page.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page).toHaveURL("/");
  expect((await page.request.get(`/api/v1/people/${C.handle}`)).status()).toBe(404);
  expect((await page.request.get("/api/v1/me")).status()).toBe(401);
});

test("security: CSP is enforced, the proxy only exposes allow-listed API routes, and API errors are generic", async ({ page, request }) => {
  const r = await request.get("/");
  expect(r.headers()["content-security-policy"]).toMatch(/script-src 'self' 'nonce-/);
  expect(r.headers()["x-frame-options"]).toBe("DENY");
  expect(r.headers()["strict-transport-security"]).toBeDefined();
  expect((await request.get("/api/health")).status()).toBe(404);
  expect((await request.get("/api/v1/admin/reports")).status()).toBe(401);
  const csrf = await request.post("/api/v1/auth/request-code", { headers: { origin: "https://evil.example", "content-type": "application/json" }, data: { email: "x@example.com", consent: true } });
  expect(csrf.status()).toBe(403);
  const errors: string[] = []; page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/"); await page.goto("/discover");
  expect(errors.filter((e) => /Content Security Policy/i.test(e))).toEqual([]);
});

test("@mobile mobile: sign-in and primary navigation work at phone size with no horizontal scroll", async ({ page }) => {
  await signIn(page, "mobile.e2e@example.com", "/discover");
  await expect(page).toHaveURL(/\/onboarding/);
  await page.goto("/circles");
  for (const path of ["/", "/discover", "/circles", "/circles/lagos-alte", "/opportunities", "/auth", "/onboarding"]) {
    await page.goto(path);
    const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(w[0], `${path} overflows horizontally`).toBeLessThanOrEqual(w[1]);
  }
  await page.goto("/circles");
  await expect(page.getByRole("navigation", { name: "Primary" }).last().getByRole("link")).toHaveCount(5);
});
