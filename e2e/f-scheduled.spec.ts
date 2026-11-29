import { expect, test } from "@playwright/test";
import { createAccount, db, mailTo, runJob } from "./helpers";

// Journey F: scheduled work is idempotent and retries failed delivery without duplicating anything.
test("Journey F: Mix Drop generation is idempotent and email delivery retries after a simulated failure", async ({ page }) => {
  await createAccount(page, "jf.user@example.com", { handle: "jf.user", name: "Fola Scheduled", roles: ["Fan"] });
  await page.goto("/circles/lagos-alte"); await page.getByRole("button", { name: "Join Circle" }).click(); await expect(page.getByRole("button", { name: /Joined/ })).toBeVisible();
  // opt in to email for Mix Drop
  await page.goto("/settings#notifications");
  await page.getByLabel("Your weekly Mix Drop by email").check();
  await expect.poll(async () => { const r = await page.request.get("/api/v1/me/notification-preferences"); return (await r.json()).find((p: any) => p.category === "mixdrop").email; }).toBe(true);

  // A Friday release strictly in the future, so it never collides with the edition created at signup for the current week.
  const d = new Date(); do { d.setUTCDate(d.getUTCDate() + 1); } while (d.getUTCDay() !== 5);
  const WEEK = d.toISOString().slice(0, 10); const AT = `${WEEK}T17:30:00Z`; // Friday 18:30 WAT
  const NOW = `--now=${AT}`;
  const pg = db(); const count = async (sql: string) => (await pg.query(sql)).rows[0].n;

  // first run with an unreachable mail server: the edition and notification are created, the email fails and is queued for retry
  const r1 = runJob(["mixdrop", NOW, "--handle=jf.user"], { SMTP_PORT: "1" });
  expect(r1).toMatchObject({ week: WEEK, created: 1, delivered: 1 });
  expect(await count(`SELECT count(*)::int n FROM mixdrop.editions WHERE handle='jf.user' AND week_start='${WEEK}'`)).toBe(1);
  expect(await count(`SELECT count(*)::int n FROM notifications.items WHERE recipient='jf.user' AND category='mixdrop' AND dedupe_key='mixdrop:${WEEK}'`)).toBe(1);
  expect(await count("SELECT count(*)::int n FROM notifications.email_outbox WHERE recipient='jf.user' AND sent_at IS NULL")).toBe(1);
  const t1 = runJob(["tick", `--now=${AT}`], { SMTP_PORT: "1" });   // the scheduler tries the email and fails
  expect(t1.email.sent).toBe(0); expect(t1.email.failed).toBeGreaterThanOrEqual(1); // other members' queued mail (e.g. moderation notices) is retried too
  expect((await pg.query("SELECT attempts, last_error FROM notifications.email_outbox WHERE recipient='jf.user'")).rows[0]).toMatchObject({ attempts: 1, last_error: "mail_send_failed" });
  expect((await mailTo("jf.user@example.com")).filter((m) => m.Subject === "Your Mix Drop is ready")).toHaveLength(0);

  // running again immediately does nothing: backoff has not elapsed
  expect((await pg.query("SELECT next_attempt_at > now() AS later FROM notifications.email_outbox WHERE recipient='jf.user'")).rows[0].later).toBe(true);
  // once the retry is due and mail works, exactly one email arrives
  await pg.query("UPDATE notifications.email_outbox SET next_attempt_at = now()");
  expect(runJob(["tick", `--now=${AT}`]).email.failed).toBe(0);
  await expect.poll(async () => (await mailTo("jf.user@example.com")).filter((m) => m.Subject === "Your Mix Drop is ready").length).toBe(1);

  // running the generation job twice more creates no duplicate edition, notification or email
  for (let i = 0; i < 2; i++) { runJob(["mixdrop", NOW, "--handle=jf.user"]); runJob(["tick", `--now=${AT}`]); }
  expect(await count(`SELECT count(*)::int n FROM mixdrop.editions WHERE handle='jf.user' AND week_start='${WEEK}'`)).toBe(1);
  expect(await count(`SELECT count(*)::int n FROM notifications.items WHERE recipient='jf.user' AND dedupe_key='mixdrop:${WEEK}'`)).toBe(1);
  expect(await count("SELECT count(*)::int n FROM notifications.email_outbox WHERE recipient='jf.user'")).toBe(1);
  expect((await mailTo("jf.user@example.com")).filter((m) => m.Subject === "Your Mix Drop is ready")).toHaveLength(1);
  await pg.end();

  // the member sees the drop, with a reason for every item, and history keeps both weeks
  await page.goto("/notifications"); await expect(page.getByText("Your Mix Drop is ready")).toBeVisible();
  await page.getByText("Your Mix Drop is ready").click(); await expect(page).toHaveURL(new RegExp(`/drop/${WEEK}`));
  await expect(page.getByRole("heading", { name: new RegExp(`Week of .*${d.getUTCDate()} ${d.toLocaleDateString("en-NG", { month: "long", timeZone: "UTC" })}`) })).toBeVisible();
  expect(await page.locator(".dropitem .why").count()).toBeGreaterThan(0);
  await expect(page.locator("aside a[href^='/drop/']")).toHaveCount(2); // the signup week and the generated week
});
