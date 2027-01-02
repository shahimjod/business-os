import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { clickAuth, PASSWORD, signUpAndLogIn } from "./helpers/auth";

test("My account: name, password with the current one, other devices signed out; axe, 375px", async ({ page, browser }) => {
  const user = await signUpAndLogIn(page, "Mine");
  const other = await (await browser.newContext()).newPage();
  const logIn = async () => {
    await other.goto("/login");
    await other.getByLabel("Work email").fill(user.email);
    await other.getByLabel("Password").fill(PASSWORD);
    await clickAuth(other, "Log in");
    await expect(other.getByRole("button", { name: /^Account: / })).toBeVisible();
  };
  await logIn();

  await page.getByRole("button", { name: `Account: ${user.name}` }).click();
  await page.getByRole("menuitem", { name: "My account" }).click();
  await expect(page.getByRole("heading", { name: "My account", level: 1 })).toBeVisible();
  const devices = page.getByRole("region", { name: "Signed-in devices" }).getByRole("listitem");
  await expect(devices).toHaveCount(2);
  await expect(devices.filter({ hasText: "This device" })).toHaveCount(1);
  await page.getByRole("button", { name: "Sign out others" }).click();
  await expect(devices).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Signed-in devices" })).toBeFocused();
  await logIn();
  await page.reload();
  await expect(devices).toHaveCount(2);
  await expectNoSeriousA11yViolations(page);

  await page.getByLabel("Your name").fill("Mina New");
  const sent = page.waitForRequest("**/api/auth/update-user");
  await page.getByRole("button", { name: "Save" }).click();
  expect((await sent).headers()["x-shown-user"]).toBeTruthy();
  await expect(page.getByRole("button", { name: "Account: Mina New" })).toBeVisible();

  const password = page.getByRole("region", { name: "Change password" });
  const change = async (current: string) => {
    await password.getByLabel("Current password").fill(current);
    await password.getByLabel("New password").fill("another good password");
    await password.getByRole("button", { name: "Change password" }).click();
  };
  const typed = password.getByLabel("Current password");
  await typed.fill("not my password");
  const show = password.getByRole("button", { name: "Show password" }).first();
  await show.click();
  await expect(typed).toHaveAttribute("type", "text");
  await expect(show).toHaveAttribute("aria-pressed", "true");
  await change("not my password"); // submitting hides it again
  await expect(typed).toHaveAttribute("type", "password");
  await expect(password.getByText("The current password is not correct.")).toBeVisible();
  await change(PASSWORD);
  await expect(page.getByText("Password changed. Your other devices are signed out.").first()).toBeVisible();
  await expect(devices).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Sign out others" })).toHaveCount(0);

  // The other device is out; this one still works.
  await other.goto("/");
  await expect(other).toHaveURL(/\/login/);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  await expect(page.getByRole("heading", { name: "My account", level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
