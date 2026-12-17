import { expect, type Browser, type Page } from "@playwright/test";
import { fillSignup, uniqueStamp, verifyAndLogIn } from "./auth";
import { latestEmailTo } from "./mailpit";

/** Owner (on `page`) invites a new user who signs up and accepts in a separate context. Returns the member. */
export async function addMember(page: Page, browser: Browser, name: string): Promise<{ name: string; email: string }> {
  const email = `e2e-qa-${uniqueStamp()}@example.com`;
  await page.goto("/settings/members?invite=1");
  const dialog = page.getByRole("dialog", { name: "Invite member" });
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByRole("button", { name: "Send invitation" }).click();
  await expect(dialog).toBeHidden();
  const link = (await latestEmailTo(email)).links.find((l) => /\/invite\/[A-Za-z0-9_-]+$/.test(l));
  expect(link).toBeTruthy();
  const ctx = await browser.newContext();
  const b = await ctx.newPage();
  await b.goto(link!);
  await b.getByRole("link", { name: "Create an account" }).click();
  await fillSignup(b, { name, email, orgName: `QA Own ${uniqueStamp()}` });
  await verifyAndLogIn(b, email);
  await expect(b).toHaveURL(/\/invite\//);
  await b.getByRole("button", { name: "Accept invitation" }).click();
  await expect(b).toHaveURL(/\/$/);
  await ctx.close();
  return { name, email };
}
