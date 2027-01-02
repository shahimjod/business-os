import { expect, type Page } from "@playwright/test";
import { latestEmailTo } from "./mailpit";

export const PASSWORD = "correct horse battery staple";

export function uniqueStamp(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Clicks a button that calls Better Auth. The production build rate-limits sign-up and sign-in (3 per 10s per
 * client), so on a 429 wait out `x-retry-after` and click again. Production limits stay enforced.
 */
export async function clickAuth(page: Page, name: string) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = page.waitForResponse((r) => r.url().includes("/api/auth/") && r.request().method() === "POST");
    res.catch(() => {}); // a throwing click must not leave an unhandled rejection
    await page.getByRole("button", { name }).click();
    const r = await res;
    if (r.status() !== 429) return;
    await page.waitForTimeout((Number(r.headers()["x-retry-after"]) || 10) * 1000 + 500);
  }
  throw new Error(`"${name}" still rate limited (429) after 4 attempts`);
}

/** Fills and submits the signup form on the current page (expects to be on /signup). Without orgName: from an invitation. */
export async function fillSignup(page: Page, u: { name: string; email: string; orgName?: string }) {
  await page.getByLabel("Your name").fill(u.name);
  await page.getByLabel("Work email").fill(u.email);
  await page.getByLabel("Password").fill(PASSWORD);
  if (u.orgName) await page.getByLabel("Organization name").fill(u.orgName);
  else await expect(page.getByLabel("Organization name")).toHaveCount(0);
  await clickAuth(page, "Create account");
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
  await clickAuth(page, "Log in");
}

/** Fresh account + organization, signed in, on Home. */
export async function signUpAndLogIn(page: Page, prefix: string): Promise<{ email: string; orgName: string; name: string }> {
  const stamp = uniqueStamp();
  const u = { name: `${prefix} User`, email: `e2e-${prefix.toLowerCase()}-${stamp}@example.com`, orgName: `${prefix} Org ${stamp}` };
  await page.goto("/signup");
  await fillSignup(page, u);
  await verifyAndLogIn(page, u.email);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Home", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: `Organization: ${u.orgName}` })).toBeVisible();
  return u;
}
