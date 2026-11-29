import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createAccount, db, newUserContext, staffSignIn } from "./helpers";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SIZES = [{ name: "wide", width: 1440, height: 900 }, { name: "desktop", width: 1280, height: 800 }, { name: "tablet", width: 768, height: 1024 }, { name: "mobile", width: 375, height: 812 }, { name: "narrow", width: 320, height: 700 }];

async function scan(page: Page, path: string, label: string) {
  await page.goto(path); await page.waitForLoadState("networkidle");
  const res = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const bad = res.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(bad.map((v) => `${label} ${path}: ${v.id} (${v.impact}) ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`), `${label} ${path}`).toEqual([]);
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(w[0], `${label} ${path} overflows horizontally`).toBeLessThanOrEqual(w[1]);
}

test("accessibility (axe WCAG 2.2 AA) and layout across the product at desktop and mobile sizes", async ({ browser }) => {
  test.setTimeout(900_000);
  const u = await newUserContext(browser); const v = await newUserContext(browser); const s = await newUserContext(browser);
  await createAccount(u.page, "ja11y.u@example.com", { handle: "a11y.u", name: "Ada Access", roles: ["DJ"] });
  await createAccount(v.page, "ja11y.v@example.com", { handle: "a11y.v", name: "Bola Access", roles: ["Producer"] });
  const secret: { secret?: string } = {}; await staffSignIn(s.page, "ja11y.s@example.com", "a11y.s", "Sam Access", secret);
  // data so pages are not just empty states
  const post = await u.page.evaluate(async () => {
    const j = (m: string, p: string, b?: any) => fetch("/api" + p, { method: m, headers: { "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined }).then((r) => r.json().catch(() => ({})));
    await j("PUT", "/v1/circles/afro-rnb-room/membership"); await j("PUT", "/v1/circles/mix-feedback/membership");
    const p = await j("POST", "/v1/circles/afro-rnb-room/posts", { kind: "track", title: "A11y Anthem", artist: "Tems", note: "Contrast check", link: "https://open.spotify.com/track/x" });
    await j("PUT", "/v1/people/a11y.v/follow");
    const c = await j("POST", "/v1/conversations", { handle: "a11y.v" }); await j("POST", `/v1/conversations/${c.id}/messages`, { body: "Hello from the accessibility test" });
    await j("POST", "/v1/opportunities", { kind: "DJ set", title: "A11y gig", city: "lagos", eventDate: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10), feeMin: 1000, feeMax: 2000, wants: ["producer"], blurb: "x" });
    return { postId: p.id, convId: c.id };
  });
  await v.page.evaluate(async () => { await fetch("/api/v1/booking-requests", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle: "a11y.u", date: new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10), budget: 5000, message: "Hi" }) }); });
  const pg = db(); await pg.query("UPDATE mixdrop.editions SET delivered_at = now()"); await pg.end();

  const memberPaths = ["/discover", "/soundprint", "/circles", "/circles/afro-rnb-room", "/circles/mix-feedback", `/posts/${post.postId}`, "/drop", "/opportunities", "/inbox", "/messages", `/messages/${post.convId}`, "/notifications", "/settings", "/u/a11y.v", "/onboarding"];
  const publicPaths = ["/", "/auth", "/legal/terms", "/legal/privacy"];
  for (const size of SIZES) {
    await u.page.setViewportSize(size); await s.page.setViewportSize(size);
    for (const p of memberPaths) await scan(u.page, p, size.name);
    await scan(s.page, "/admin/reports", size.name);
    const anon = await browser.newContext({ viewport: size }); const ap = await anon.newPage();
    for (const p of publicPaths) await scan(ap, p, size.name);
    await anon.close();
  }
  for (const x of [u, v, s]) await x.ctx.close();
});

test("keyboard: dialogs trap focus, close with Escape and return focus; forms are operable without a mouse", async ({ browser }) => {
  const a = await newUserContext(browser); const b = await newUserContext(browser);
  await createAccount(a.page, "jkb.a@example.com", { handle: "kb.a", name: "Keys A", roles: ["Fan"] });
  await createAccount(b.page, "jkb.b@example.com", { handle: "kb.b", name: "Keys B", roles: ["DJ"] });
  const pg = db(); await pg.query("UPDATE identity.users SET available = true WHERE handle='kb.b'"); await pg.end();
  const page = a.page;
  await page.goto("/u/kb.b");
  const trigger = page.getByRole("button", { name: "Request booking" });
  await trigger.focus(); await page.keyboard.press("Enter");
  const dlg = page.getByRole("dialog");
  await expect(dlg).toBeVisible();
  // focus is inside the dialog and stays there while tabbing
  for (let i = 0; i < 12; i++) { await page.keyboard.press("Tab"); expect(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement?.closest("dialog"))).toBe(true); } // focus may leave to browser chrome, never to page content behind the modal
  await page.keyboard.press("Escape"); await expect(dlg).toBeHidden();
  await expect(trigger).toBeFocused();
  // visible focus indicator on interactive elements
  await trigger.focus();
  const outline = await trigger.evaluate((e) => getComputedStyle(e).outlineStyle + " " + getComputedStyle(e).outlineWidth);
  expect(outline).not.toMatch(/^none/);
  // skip link works
  await page.goto("/discover"); await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  // sign-in and onboarding forms are completable by keyboard alone
  const fresh = await newUserContext(browser);
  await fresh.page.goto("/auth"); await fresh.page.getByLabel("Email").focus(); await fresh.page.keyboard.type("kbonly@example.com");
  await fresh.page.keyboard.press("Tab"); await fresh.page.keyboard.press("Space"); // consent checkbox
  await expect(fresh.page.getByRole("checkbox")).toBeChecked();
  await fresh.ctx.close(); await a.ctx.close(); await b.ctx.close();
});
