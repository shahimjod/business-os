import { qaAccounts } from "../../../../qa/lib/guard.ts";
import { clickAuth } from "../helpers/auth";
import { expect, test } from "./fixtures";

// Discovered by the orbit-qa agent 2026-12-21: login, bad credentials, logout, protected route redirect.
test("auth: bad credentials, login, sign out, protected route sends to login", async ({ page, loginAs }) => {
  await page.goto("/login");
  await page.getByLabel("Work email").fill(qaAccounts(process.env).emails.owner);
  await page.getByLabel("Password").fill("definitely-not-the-password");
  await clickAuth(page, "Log in");
  await expect(page.getByText("Email or password is incorrect.")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);

  await loginAs("owner");
  await expect(page.getByRole("button", { name: /^Organization: / })).toBeVisible();

  await page.getByRole("button", { name: /^Account: / }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/directory/companies");
  await expect(page).toHaveURL(/\/login/);
});
