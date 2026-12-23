import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { fillSignup, uniqueStamp, verifyAndLogIn } from "./helpers/auth";
import { openPalette } from "./helpers/palette";

test("sign up, verify, land on Home, navigate with the command palette", async ({ page }) => {
  const stamp = uniqueStamp();
  const email = `e2e-${stamp}@example.com`;
  const orgName = `Acme ${stamp}`;

  const res = await page.goto("/signup");
  const h = res!.headers();
  expect.soft(h["x-frame-options"]).toBe("DENY");
  const csp = h["content-security-policy"]?.split("; ") ?? [];
  for (const d of ["default-src 'self'", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'"]) {
    expect.soft(csp).toContain(d);
  }
  if (process.env.E2E_PROD === "1") {
    expect.soft(csp).toContain("script-src 'self' 'unsafe-inline'"); // no 'unsafe-eval' in the production build
    expect.soft(h["strict-transport-security"]).toBe("max-age=31536000; includeSubDomains");
  }
  expect.soft(h["referrer-policy"]).toBe("no-referrer");
  expect.soft(h["x-content-type-options"]).toBe("nosniff");
  await expectNoSeriousA11yViolations(page);
  await fillSignup(page, { name: "Ada Lovelace", email, orgName });

  // No auto sign-in: the link proves inbox access only, so the password is still required (anti pre-hijack).
  await verifyAndLogIn(page, email);

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Home", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: `Organization: ${orgName}` })).toBeVisible();
  await expect(page.getByText(/^Trial ends .+, 14 days left$/)).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Setup progress" })).toHaveAttribute("aria-valuemax", "3");
  await expectNoSeriousA11yViolations(page);

  await openPalette(page, "tax");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/settings\/tax-rates$/);

  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Open navigation" })).toBeVisible();
});
