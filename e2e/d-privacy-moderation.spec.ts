import { expect, test } from "@playwright/test";
import { createAccount, db, newUserContext, signIn, staffSignIn, totp } from "./helpers";
import { readFileSync } from "fs";

// Journey D: reporting, staff review with MFA, decision + notification, appeal, export, deletion.
test("Journey D: report → staff decision → notification → appeal → resolution; then export and account deletion", async ({ browser }) => {
  test.setTimeout(180_000);
  const reporter = await newUserContext(browser); const author = await newUserContext(browser); const staff = await newUserContext(browser);
  const secret: { secret?: string } = {};
  await createAccount(reporter.page, "jd.reporter@example.com", { handle: "jd.reporter", name: "Rita Reporter", roles: ["Fan"] });
  await createAccount(author.page, "jd.author@example.com", { handle: "jd.author", name: "Aiden Author", roles: ["Producer"] });
  await staffSignIn(staff.page, "jd.staff@example.com", "jd.staff", "Sam Staff", secret);

  // author posts in a Circle; reporter reports it
  for (const u of [reporter, author]) { await u.page.goto("/circles/lagos-alte"); await u.page.getByRole("button", { name: "Join Circle" }).click(); await expect(u.page.getByRole("button", { name: /Joined/ })).toBeVisible(); }
  await author.page.getByText("Share a drop").click();
  await author.page.getByLabel("Title", { exact: true }).fill("Totally Fine Track"); await author.page.getByLabel("Why does it matter?").fill("BUY MY COURSE now at scam.example");
  await author.page.getByRole("button", { name: "Share with the Circle" }).click();
  await expect(author.page.getByText("BUY MY COURSE")).toBeVisible();
  await reporter.page.reload();
  await reporter.page.locator("article.drow", { hasText: "Totally Fine Track" }).getByRole("button", { name: "Report" }).click();
  await reporter.page.getByLabel("Spam").check(); await reporter.page.getByLabel("Details (optional)").fill("Advertising a scam course");
  await reporter.page.getByRole("button", { name: "Send report" }).click();
  await expect(reporter.page.getByText("Report sent")).toBeVisible();

  // staff (after MFA) reviews, must give a reason, removes the post
  await staff.page.goto("/admin/reports");
  const rep = staff.page.locator("article.card", { hasText: "Totally Fine Track" });
  await expect(rep).toBeVisible(); await expect(rep.getByText("BUY MY COURSE")).toBeVisible();
  await rep.getByRole("button", { name: "Remove post" }).click();
  await expect(staff.page.getByRole("button", { name: "Confirm" })).toBeDisabled(); // a documented reason is mandatory
  await staff.page.getByLabel(/Reason/).fill("Advertising, against the Circle norms");
  await staff.page.getByRole("button", { name: "Confirm" }).click();
  await expect(staff.page.locator(".toast", { hasText: "Recorded" })).toBeVisible();

  // decision recorded; author and reporter notified; post is gone
  const pg = db(); const dec = (await pg.query("SELECT action, reason, status FROM moderation.decisions WHERE subject='jd.author'")).rows; await pg.end();
  expect(dec).toEqual([{ action: "remove_post", reason: "Advertising, against the Circle norms", status: "in_effect" }]);
  await author.page.goto("/notifications");
  await expect(author.page.getByText("One of your posts was removed by moderators")).toBeVisible();
  await reporter.page.goto("/notifications"); await expect(reporter.page.getByText("We reviewed your report")).toBeVisible();
  await reporter.page.goto("/circles/lagos-alte"); await expect(reporter.page.getByText("Totally Fine Track")).toHaveCount(0);

  // the author appeals; staff overturn; the post is restored
  await author.page.goto("/settings#appeals");
  await expect(author.page.getByText("Reason: Advertising, against the Circle norms")).toBeVisible();
  await author.page.getByRole("button", { name: "Appeal this decision" }).click();
  await author.page.getByLabel("Your explanation").fill("It was a joke about a fictional course, not a real ad.");
  await author.page.getByRole("button", { name: "Submit appeal" }).click();
  await expect(author.page.getByText("Appeal submitted")).toBeVisible();
  await staff.page.goto("/admin/reports"); await staff.page.getByRole("tab", { name: /Appeals/ }).click();
  await expect(staff.page.getByText("It was a joke about a fictional course")).toBeVisible();
  await staff.page.getByRole("button", { name: "Overturn" }).click();
  await staff.page.getByLabel(/Reason/).fill("Context accepted, restoring the post");
  await staff.page.getByRole("button", { name: "Confirm" }).click();
  await expect(staff.page.getByText("No open appeals.")).toBeVisible();
  await author.page.goto("/notifications"); await expect(author.page.getByText("Your appeal succeeded")).toBeVisible();
  await reporter.page.goto("/circles/lagos-alte"); await expect(reporter.page.getByText("Totally Fine Track")).toBeVisible();

  // export: a valid, parseable file with the member's own data
  await author.page.goto("/settings");
  const dl = author.page.waitForEvent("download");
  await author.page.getByRole("button", { name: "Download my data" }).click();
  const file = await (await dl).path(); const data = JSON.parse(readFileSync(file!, "utf8"));
  expect(data).toMatchObject({ schemaVersion: 1, account: { email: "jd.author@example.com" }, profile: { handle: "jd.author" } });
  expect(data.posts.map((p: any) => p.title)).toContain("Totally Fine Track"); expect(data.moderationDecisions).toHaveLength(1);
  expect(JSON.stringify(data)).not.toContain("jd.reporter@example.com");

  // deletion: sessions revoked, data gone, retention rules applied
  await author.page.getByRole("button", { name: "Delete my account" }).click();
  await author.page.getByLabel(/Type/).fill("jd.author"); await author.page.getByRole("button", { name: "Delete permanently" }).click();
  await expect(author.page).toHaveURL("/");
  expect((await author.page.request.get("/api/v1/me")).status()).toBe(401);
  const pg2 = db();
  expect((await pg2.query("SELECT count(*)::int n FROM identity.users WHERE handle='jd.author'")).rows[0].n).toBe(0);
  expect((await pg2.query("SELECT count(*)::int n FROM circles.drops WHERE by='jd.author'")).rows[0].n).toBe(0);
  expect((await pg2.query("SELECT count(*)::int n FROM moderation.decisions WHERE subject='jd.author'")).rows[0].n).toBe(0); // decisions no longer point at a person
  await pg2.end();
  for (const x of [reporter, author, staff]) await x.ctx.close();
});
