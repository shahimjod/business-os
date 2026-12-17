import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { latestEmailTo } from "./helpers/mailpit";

async function expectNoSeriousA11yViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

test("sign up, verify, land on Home, navigate with the command palette", async ({ page }) => {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `e2e-${stamp}@example.com`;
  const orgName = `Acme ${stamp}`;

  const res = await page.goto("/signup");
  const h = res!.headers();
  expect.soft(h["x-frame-options"]).toBe("DENY");
  expect.soft(h["content-security-policy"]).toBe("frame-ancestors 'none'");
  expect.soft(h["referrer-policy"]).toBe("no-referrer");
  expect.soft(h["x-content-type-options"]).toBe("nosniff");
  await expectNoSeriousA11yViolations(page);
  await page.getByLabel("Your name").fill("Ada Lovelace");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill("correct horse battery staple");
  await page.getByLabel("Organization name").fill(orgName);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();

  const mail = await latestEmailTo(email);
  const verify = mail.links.find((l) => l.includes("/verify-email?token="));
  expect(verify).toBeTruthy();
  await page.goto(verify!);
  // No auto sign-in: the link proves inbox access only, so the password is still required (anti pre-hijack).
  await expect(page).toHaveURL(/\/login\?/);
  await expect(page.getByText("Email verified")).toBeVisible();
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill("correct horse battery staple");
  await page.getByRole("button", { name: "Log in" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("main")).toContainText(orgName);
  await expect(page.getByText("14 days left")).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await page.keyboard.press("Control+K");
  const search = page.getByRole("combobox", { name: "Search commands" });
  await expect(search).toBeFocused();
  await search.fill("tax");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/settings\/tax-rates$/);

  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByRole("navigation", { name: "Modules" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Open navigation" })).toBeVisible();
});
