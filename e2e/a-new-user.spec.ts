import { expect, test } from "@playwright/test";
import { createAccount, newUserContext, signIn } from "./helpers";

// Journey A: a brand-new member from registration to a persisted music post.
test("Journey A: new member registers, builds a Soundprint, follows, joins a Circle, posts music, and it all persists", async ({ page, browser }) => {
  const other = await newUserContext(browser);
  await createAccount(other.page, "ja.other@example.com", { handle: "ja.other", name: "Ola Other", roles: ["DJ"] });
  await createAccount(page, "ja.new@example.com", { handle: "ja.new", name: "Ada New", roles: ["Vocalist"] });

  // Discover: follow a real member
  await page.goto("/discover");
  const row = page.locator(".prow, .top-match", { hasText: "@ja.other" }).first();
  await row.getByRole("button", { name: "Follow" }).click();
  await expect(row.getByRole("button", { name: "Following" })).toBeVisible();

  // Join a Circle and post a music reference
  await page.goto("/circles/afro-rnb-room");
  await page.getByRole("button", { name: "Join Circle" }).click();
  await expect(page.getByRole("button", { name: /Joined/ })).toBeVisible();
  await page.getByText("Share a drop").click();
  await page.getByLabel("Title", { exact: true }).fill("Midnight Study");
  await page.getByLabel("Artist").fill("Tems");
  await page.getByLabel("Why does it matter?").fill("The bass answers the second verse.");
  // unsafe or unsupported links are refused before anything is sent
  await page.getByLabel("Listening link (optional)").fill("javascript:alert(1)");
  await expect(page.getByText(/supported music service|Use a link from/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Share with the Circle" })).toBeDisabled();
  await page.getByLabel("Listening link (optional)").fill("https://open.spotify.com/track/abc123");
  await page.getByRole("button", { name: "Share with the Circle" }).click();
  const card = page.locator("article.drow", { hasText: "Midnight Study" }).first();
  await expect(card).toBeVisible();
  const link = card.getByRole("link", { name: /Listen on Spotify/ });
  await expect(link).toHaveAttribute("href", "https://open.spotify.com/track/abc123");
  await expect(link).toHaveAttribute("target", "_blank"); await expect(link).toHaveAttribute("rel", /noopener/);
  await expect(card.getByRole("button", { name: "Edit" })).toBeVisible();

  // persists after refresh
  await page.reload();
  await expect(page.getByRole("button", { name: /Joined/ })).toBeVisible();
  await expect(page.locator("article.drow", { hasText: "Midnight Study" })).toBeVisible();

  // ... and in a completely fresh session
  const fresh = await newUserContext(browser);
  await signIn(fresh.page, "ja.new@example.com", "/circles/afro-rnb-room");
  await expect(fresh.page.getByRole("button", { name: /Joined/ })).toBeVisible();
  await expect(fresh.page.locator("article.drow", { hasText: "Midnight Study" }).getByRole("button", { name: "Edit" })).toBeVisible();
  await fresh.page.goto("/u/ja.other"); await expect(fresh.page.getByRole("button", { name: "Following" })).toBeVisible();
  await fresh.page.goto("/soundprint"); await expect(fresh.page.getByRole("heading", { name: "Ada New" })).toBeVisible();

  // owner can edit and delete; deletion disappears for everyone
  await page.goto("/circles/afro-rnb-room");
  await page.locator("article.drow", { hasText: "Midnight Study" }).getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Why does it matter?").last().fill("Edited: still the best second verse.");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Edited: still the best second verse.")).toBeVisible();
  await page.locator("article.drow", { hasText: "Midnight Study" }).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete post" }).click();
  await expect(page.locator("article.drow", { hasText: "Midnight Study" })).toHaveCount(0);
  await other.ctx.close(); await fresh.ctx.close();
});
