import { expect, test } from "@playwright/test";
import { createAccount, newUserContext } from "./helpers";

// Control audit: no console errors or failed same-origin requests while walking every member page, and the account menu is keyboard-operable.
test("member pages load without console errors or failed requests; account menu works by keyboard", async ({ browser }) => {
  test.setTimeout(120_000);
  const u = await newUserContext(browser); const page = u.page;
  await createAccount(page, "iaudit.u@example.com", { handle: "iaudit.u", name: "Ife Audit", roles: ["DJ"] });
  const problems: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") problems.push(`console: ${m.text()}`); });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("response", (r) => { if (r.url().startsWith("http://localhost:3100") && r.status() >= 500) problems.push(`${r.status()} ${r.url()}`); });
  for (const p of ["/discover", "/soundprint", "/circles", "/circles/afro-rnb-room", "/drop", "/opportunities", "/inbox", "/messages", "/notifications", "/settings", "/u/iaudit.u"]) {
    const res = await page.goto(p); expect(res?.status(), p).toBeLessThan(400); await page.waitForLoadState("networkidle");
    await expect(page.locator("main h1").first(), p).toBeVisible();
  }
  expect(problems).toEqual([]);

  await page.setViewportSize({ width: 375, height: 812 }); await page.goto("/discover");
  const trigger = page.getByRole("button", { name: /Account menu/ }).first();
  await trigger.focus(); await page.keyboard.press("ArrowDown");
  const items = page.getByRole("menuitem");
  await expect(items.first()).toBeFocused();
  await page.keyboard.press("End"); await expect(items.last()).toBeFocused();
  await page.keyboard.press("ArrowDown"); await expect(items.first()).toBeFocused();
  await page.keyboard.press("Escape"); await expect(items).toHaveCount(0); await expect(trigger).toBeFocused();
  await u.ctx.close();
});
