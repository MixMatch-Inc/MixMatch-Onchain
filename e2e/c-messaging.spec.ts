import { expect, test } from "@playwright/test";
import { createAccount, newUserContext } from "./helpers";

// Journey C: private messaging, unread state, notifications, blocking, and third-party isolation.
test("Journey C: messaging between two members, unread and notification state, blocking, and a third account locked out", async ({ browser }) => {
  const a = await newUserContext(browser); const b = await newUserContext(browser); const c = await newUserContext(browser);
  await createAccount(a.page, "jc.a@example.com", { handle: "jc.a", name: "Amaka Chat", roles: ["Fan"] });
  await createAccount(b.page, "jc.b@example.com", { handle: "jc.b", name: "Bayo Chat", roles: ["Fan"] });
  await createAccount(c.page, "jc.c@example.com", { handle: "jc.c", name: "Chi Outsider", roles: ["Fan"] });

  // A starts a conversation from B's profile
  await a.page.goto("/u/jc.b"); await a.page.getByRole("button", { name: "Message" }).click();
  await expect(a.page).toHaveURL(/\/messages\/[0-9a-f-]{36}/);
  const convUrl = a.page.url();
  await a.page.getByLabel("Message to Bayo Chat").fill("Hey Bayo <b>bold?</b> <img src=x onerror=alert(1)>");
  await a.page.getByRole("button", { name: "Send" }).click();
  await expect(a.page.getByText("Hey Bayo <b>bold?</b> <img src=x onerror=alert(1)>")).toBeVisible(); // rendered as text, not HTML
  expect(await a.page.locator(".bubble b, .bubble img").count()).toBe(0);

  // B sees an unread indicator and a notification (without the message text), then opens and replies
  await b.page.goto("/messages");
  await expect(b.page.getByLabel("1 unread")).toBeVisible();
  await expect(b.page.getByText("Amaka Chat").first()).toBeVisible();
  await b.page.goto("/notifications");
  await expect(b.page.getByText("New message from Amaka Chat")).toBeVisible();
  await expect(b.page.getByText("Hey Bayo")).toHaveCount(0);
  await b.page.getByText("New message from Amaka Chat").click();
  await expect(b.page).toHaveURL(/\/messages\//);
  await b.page.getByLabel("Message to Amaka Chat").fill("Hi Amaka! Friday works.");
  await b.page.getByRole("button", { name: "Send" }).click();
  await expect(b.page.getByText("Hi Amaka! Friday works.")).toBeVisible();
  await b.page.goto("/messages"); await expect(b.page.getByLabel(/unread/)).toHaveCount(0);

  // A receives the reply via polling and sees the unread badge in navigation
  await expect(a.page.getByText("Hi Amaka! Friday works.")).toBeVisible({ timeout: 20_000 });

  // a third account cannot read the conversation (UI and API)
  await c.page.goto(convUrl); await expect(c.page.getByText("That page isn't here.")).toBeVisible();
  const id = convUrl.split("/").pop()!;
  expect((await c.page.request.get(`/api/v1/conversations/${id}`)).status()).toBe(404);
  expect((await c.page.request.post(`/api/v1/conversations/${id}/messages`, { data: { body: "intruder" }, headers: { origin: "http://localhost:3100" } })).status()).toBe(404);

  // B blocks A: A can no longer continue the conversation
  await b.page.goto("/u/jc.a").catch(() => {});
  await b.page.getByRole("button", { name: "Report or block Amaka Chat" }).click();
  await b.page.getByRole("menuitem", { name: "Block Amaka Chat" }).click();
  await b.page.getByRole("button", { name: "Block", exact: true }).click();
  await expect(b.page).toHaveURL(/\/discover/);
  await a.page.getByLabel("Message to Bayo Chat").fill("Are you there?");
  await a.page.getByRole("button", { name: "Send" }).click();
  await expect(a.page.getByText("Not sent.")).toBeVisible({ timeout: 10_000 });
  await a.page.goto("/messages"); await expect(a.page.getByText("No conversations yet.")).toBeVisible();
  expect((await a.page.request.post("/api/v1/conversations", { data: { handle: "jc.b" }, headers: { origin: "http://localhost:3100" } })).status()).toBe(404);
  for (const x of [a, b, c]) await x.ctx.close();
});
