import { expect, test } from "@playwright/test";
import { createAccount, newUserContext, signIn } from "./helpers";

// Journey B: creator profile, booking inquiry + inbox, gig posting, application review, outcome notification.
test("Journey B: creator opportunities, from profile to booking inbox to gig decisions and notifications", async ({ browser }) => {
  const creator = await newUserContext(browser); const booker = await newUserContext(browser); const poster = await newUserContext(browser);
  await createAccount(creator.page, "jb.creator@example.com", { handle: "jb.creator", name: "Kemi Creator", roles: ["DJ", "Producer"] });
  await createAccount(booker.page, "jb.booker@example.com", { handle: "jb.booker", name: "Tunde Booker", roles: ["Promoter"] });
  await createAccount(poster.page, "jb.poster@example.com", { handle: "jb.poster", name: "Poster Pat", roles: ["Promoter"] });

  // creator completes their profile: available for bookings with a rate card
  await creator.page.goto("/settings");
  await creator.page.getByLabel("I'm taking booking requests").check();
  await creator.page.getByLabel("Rate from (₦)").fill("120000"); await creator.page.getByLabel("Rate to (₦)").fill("300000");
  await creator.page.getByLabel("Bio").fill("Afro-house and alté edits, Lagos.");
  await creator.page.getByRole("button", { name: "Save changes" }).click();
  await expect(creator.page.getByText("Profile saved")).toBeVisible();

  // another member sends a booking inquiry from the public profile
  await booker.page.goto("/u/jb.creator");
  await expect(booker.page.getByText("Taking bookings")).toBeVisible();
  await expect(booker.page.getByText("₦120,000 – ₦300,000")).toBeVisible();
  await booker.page.getByRole("button", { name: "Request booking" }).click();
  await booker.page.getByLabel("Event date").fill(new Date(Date.now() + 21 * 86400_000).toISOString().slice(0, 10));
  await booker.page.getByLabel("Budget (₦)").fill("150000");
  await booker.page.getByLabel("What's the night?").fill("Thursday launch, 300 cap, two hours.");
  await booker.page.getByRole("button", { name: "Send request" }).click();
  await expect(booker.page.getByRole("heading", { name: "Request sent" })).toBeVisible();

  // the creator is notified and finds it in the inbox
  await creator.page.goto("/notifications");
  await expect(creator.page.getByText("Tunde Booker sent you a booking inquiry")).toBeVisible();
  await creator.page.getByText("Tunde Booker sent you a booking inquiry").click();
  await expect(creator.page).toHaveURL(/\/inbox/);
  await expect(creator.page.getByText("Thursday launch, 300 cap")).toBeVisible();
  await creator.page.getByRole("button", { name: "Accept" }).click();
  await booker.page.goto("/notifications");
  await expect(booker.page.getByText("Kemi Creator accepted your booking inquiry")).toBeVisible();

  // a user posts a gig; another applies; the owner reviews and changes status
  await poster.page.goto("/opportunities");
  await poster.page.getByRole("button", { name: "Post a gig" }).click();
  await poster.page.getByLabel("Title").fill("Journey B warm-up slot");
  await poster.page.getByLabel("Date").fill(new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10));
  await poster.page.getByLabel("Fee from (₦)").fill("90000"); await poster.page.getByLabel("Fee to (₦)").fill("160000");
  await poster.page.getByRole("button", { name: "Post gig" }).click();
  await expect(poster.page.getByText("Journey B warm-up slot")).toBeVisible();

  await creator.page.goto("/opportunities");
  const card = creator.page.locator("article.opp", { hasText: "Journey B warm-up slot" });
  await card.getByRole("button", { name: "Apply" }).click();
  await creator.page.getByLabel("Why you?").fill("Resident DJ in Lekki, five years.");
  await creator.page.getByRole("button", { name: "Send application" }).click();
  await expect(creator.page.getByText("Application sent")).toBeVisible();

  await poster.page.goto("/notifications");
  await expect(poster.page.getByText("Kemi Creator applied to “Journey B warm-up slot”")).toBeVisible();
  await poster.page.goto("/opportunities"); await poster.page.getByRole("tab", { name: /My gigs/ }).click();
  await poster.page.getByRole("button", { name: /Applicants \(1\)/ }).click();
  await expect(poster.page.getByText("Resident DJ in Lekki")).toBeVisible();
  await poster.page.getByRole("button", { name: "Shortlist" }).click();
  await poster.page.getByRole("button", { name: "Accept" }).click();
  await expect(poster.page.getByText("accepted", { exact: true })).toBeVisible();

  // the applicant sees the right result and gets the notification
  await creator.page.goto("/opportunities"); await creator.page.getByRole("tab", { name: /^Applied/ }).click();
  await expect(creator.page.getByText("accepted", { exact: true })).toBeVisible();
  await creator.page.goto("/notifications");
  await expect(creator.page.getByText("Your application to “Journey B warm-up slot” was accepted")).toBeVisible();
  for (const c of [creator, booker, poster]) await c.ctx.close();
});
