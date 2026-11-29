import { expect, type Page, type BrowserContext, type Browser } from "@playwright/test";
import { Pool } from "pg";
import { execFileSync } from "child_process";
import * as OTPAuth from "otpauth";
export const db = () => new Pool({ connectionString: "postgres://mixmatch:mixmatch_dev@localhost:5439/mixmatch_test" });

/** Reads the newest sign-in code sent to an address from Mailpit (the dev SMTP catcher). */
export async function latestCode(email: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const list = await (await fetch(`http://localhost:8026/api/v1/search?query=${encodeURIComponent("to:" + email)}`)).json();
    const m = list.messages?.[0];
    if (m) { const full = await (await fetch(`http://localhost:8026/api/v1/message/${m.ID}`)).json(); const code = full.Text.match(/\b(\d{6})\b/)?.[1]; if (code) { await fetch("http://localhost:8026/api/v1/messages", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ IDs: [m.ID] }) }); return code; } }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no code email for " + email);
}

export async function signIn(page: Page, email: string, next = "/discover") {
  { const pg = db(); await pg.query("DELETE FROM auth.rate_limits; DELETE FROM auth.login_codes WHERE consumed_at IS NULL"); await pg.end(); } // journeys sign the same few users in repeatedly; throttling is covered by the API suite
  await page.goto(`/auth?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByLabel("6-digit code")).toBeVisible();
  await page.getByLabel("6-digit code").fill(await latestCode(email));
  await page.getByRole("button", { name: "Verify and continue" }).click();
}

/** Full onboarding through the UI for a brand-new account. */
export async function createAccount(page: Page, email: string, o: { handle: string; name: string; city?: string; roles?: string[] }) {
  await signIn(page, email, "/discover");
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByRole("button", { name: new RegExp(o.city ?? "Lagos") }).first().click();
  await page.getByRole("button", { name: "Continue" }).click();
  for (const a of ["Tems", "Amaarae", "Santi", "Cruel Santino", "Lojay"]) await page.getByRole("button", { name: a, exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Late night drive" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: /Discover music/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Display name").fill(o.name);
  await page.getByLabel("Handle").fill(o.handle);
  const want = o.roles ?? ["DJ"];
  for (const r of want.filter((x) => x !== "Fan")) await page.getByRole("button", { name: r, exact: true }).click();
  if (!want.includes("Fan")) await page.getByRole("button", { name: "Fan", exact: true }).click(); // Fan is preselected
  await page.getByRole("button", { name: "Save my Soundprint" }).click();
  await expect(page.getByRole("link", { name: "See who's like you" })).toBeVisible(); // only rendered once the server has saved everything
}
export async function newUserContext(browser: Browser): Promise<{ ctx: BrowserContext; page: Page }> { const ctx = await browser.newContext(); return { ctx, page: await ctx.newPage() }; }

export const TEST_DB_URL = "postgres://mixmatch:mixmatch_dev@localhost:5439/mixmatch_test";
export const totp = (secret: string, ts = Date.now()) => new OTPAuth.TOTP({ algorithm: "SHA1", digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(secret) }).generate({ timestamp: ts });

/** Runs the same on-demand job command operators use (scripts/run-job.ts). `env` can point SMTP somewhere unreachable to simulate delivery failure. */
export function runJob(args: string[], env: Record<string, string> = {}) {
  const out = execFileSync("pnpm", ["--filter", "@mixmatch/api", "exec", "ts-node", "--transpile-only", "scripts/run-job.ts", ...args], { env: { ...process.env, NODE_ENV: "development", DATABASE_URL: TEST_DB_URL, WEB_ORIGIN: "http://localhost:3100", EMAIL_NOTIFICATIONS: "true", STAFF_MFA_REQUIRED: "true", ...env }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return JSON.parse(out.trim().split("\n").pop()!);
}
export async function mailTo(email: string): Promise<{ Subject: string }[]> {
  const list = await (await fetch(`http://localhost:8026/api/v1/search?query=${encodeURIComponent("to:" + email)}`)).json();
  return list.messages ?? [];
}
/** Enrols a staff member in TOTP through the real UI and returns the secret. */
export async function staffSignIn(page: Page, email: string, handle: string, name: string, secretStore: { secret?: string }) {
  await createAccount(page, email, { handle, name, roles: ["Fan"] });
  const pg = db(); await pg.query("UPDATE identity.accounts SET is_staff = true WHERE email = $1", [email]); await pg.end();
  await page.goto("/admin/reports");
  await page.getByRole("button", { name: "Set up authenticator" }).click();
  secretStore.secret = (await page.locator("code").first().innerText()).trim();
  await page.getByLabel("6-digit code").fill(totp(secretStore.secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByRole("heading", { name: "Save your recovery codes." })).toBeVisible();
  await page.getByRole("button", { name: /I've saved them/ }).click();
  await expect(page.getByRole("heading", { name: "Staff console." })).toBeVisible();
}
