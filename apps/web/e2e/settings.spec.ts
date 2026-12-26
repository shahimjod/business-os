import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";

test("organization, teams, tax rate archive/undo and currencies", async ({ page }) => {
  await signUpAndLogIn(page, "Settings");

  // Organization profile.
  await page.goto("/settings/organization");
  await expect(page.getByRole("heading", { name: "Organization", exact: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  const renamed = `Renamed ${Date.now()}`;
  await page.getByLabel("Organization name").fill(renamed);
  await page.getByRole("combobox", { name: /^Fiscal year starts/ }).click();
  await page.getByRole("option", { name: "April" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Changes saved").first()).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Organization name")).toHaveValue(renamed);
  await expect(page.getByRole("combobox", { name: /^Fiscal year starts/ })).toContainText("April");

  // Teams: palette deep link opens create-team.
  await page.goto("/settings/teams?create=1");
  const create = page.getByRole("dialog", { name: "Create team" });
  await expect(create).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await create.getByLabel("Team name").fill("Sales");
  await create.getByRole("button", { name: "Save" }).click();
  await expect(create).toBeHidden();
  await expect(page.getByRole("main")).toContainText("Sales");
  // Duplicate name -> conflict toast.
  await page.getByRole("button", { name: "Create team" }).click();
  await page.getByRole("dialog", { name: "Create team" }).getByLabel("Team name").fill("sales");
  await page.getByRole("dialog", { name: "Create team" }).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("A team with this name already exists").first()).toBeVisible();
  await page.keyboard.press("Escape");

  // Tax rate with decimals, archive with undo.
  await page.goto("/settings/tax-rates");
  await page.getByRole("button", { name: "New tax rate" }).click();
  const sheet = page.getByRole("dialog", { name: "New tax rate" });
  await sheet.getByLabel("Name").fill("Sales tax");
  await sheet.getByLabel("Rate (%)").fill("abc");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByText("Enter a percentage")).toBeVisible();
  await sheet.getByLabel("Rate (%)").fill("7.25");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("table")).toContainText("7.25%");
  await page.getByRole("button", { name: "Archive Sales tax" }).click();
  await expect(page.getByRole("table")).not.toContainText("Sales tax");
  await expect(page.getByRole("table")).toBeFocused();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("table")).toContainText("Sales tax");

  // Currencies: searchable, base currency locked.
  await page.goto("/settings/currencies");
  await expectNoSeriousA11yViolations(page);
  await expect(page.getByRole("switch", { name: "USD" })).toBeDisabled();
  await page.getByRole("searchbox", { name: "Search currencies" }).fill("euro");
  const eur = page.getByRole("switch", { name: "EUR" });
  await expect(eur).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "JPY" })).toHaveCount(0);
  await eur.click();
  await expect(eur).toBeChecked();
  await expect(page.getByText("EUR enabled").first()).toBeVisible(); // server confirmed
  await page.reload();
  await expect(page.getByRole("switch", { name: "EUR" })).toBeChecked();
});
