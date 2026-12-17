import { expect, type Page } from "@playwright/test";
import { latestEmailTo } from "./mailpit";

export const PASSWORD = "correct horse battery staple";

export function uniqueStamp(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Fills and submits the signup form on the current page (expects to be on /signup). */
export async function fillSignup(page: Page, u: { name: string; email: string; orgName: string }) {
  await page.getByLabel("Your name").fill(u.name);
  await page.getByLabel("Work email").fill(u.email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByLabel("Organization name").fill(u.orgName);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
}

/** Opens the emailed verification link and logs in with the password (verification never signs in). */
export async function verifyAndLogIn(page: Page, email: string) {
  const mail = await latestEmailTo(email);
  const verify = mail.links.find((l) => l.includes("/verify-email?token="));
  expect(verify).toBeTruthy();
  await page.goto(verify!);
  await expect(page).toHaveURL(/\/login\?/);
  await expect(page.getByText("Email verified")).toBeVisible();
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
}

/** Fresh account + organization, signed in, on Home. */
export async function signUpAndLogIn(page: Page, prefix: string): Promise<{ email: string; orgName: string; name: string }> {
  const stamp = uniqueStamp();
  const u = { name: `${prefix} User`, email: `e2e-${prefix.toLowerCase()}-${stamp}@example.com`, orgName: `${prefix} Org ${stamp}` };
  await page.goto("/signup");
  await fillSignup(page, u);
  await verifyAndLogIn(page, u.email);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("main")).toContainText(u.orgName);
  return u;
}
