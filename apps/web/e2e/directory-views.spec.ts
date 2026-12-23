import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";

test("saved views: save a filter, reload, reopen it from the menu, rename and delete, axe", async ({ page }) => {
  await signUpAndLogIn(page, "Views");
  await page.goto("/directory/companies");

  // Two companies in different industries.
  for (const [name, industry] of [["Dock Ltd", "Logistics"], ["Shop Ltd", "Retail"]] as const) {
    await page.getByRole("button", { name: "New company" }).click();
    const dialog = page.getByRole("dialog", { name: "New company" });
    await dialog.getByLabel("Name").fill(name);
    await dialog.getByLabel("Industry").fill(industry);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
  }
  const table = page.getByRole("table", { name: "Companies" });

  // Filter by industry, then save the view.
  await page.goto("/directory/companies?industry=Logistics");
  await expect(table.getByRole("link")).toHaveCount(1);
  await page.getByRole("button", { name: "Views", exact: true }).click();
  await page.getByRole("menuitem", { name: "Save current view…" }).click();
  const save = page.getByRole("dialog", { name: "Save current view…" });
  await save.getByLabel("View name").fill("Logistics clients");
  await expectNoSeriousA11yViolations(page);
  await save.getByRole("button", { name: "Save" }).click();
  await expect(save).toBeHidden();

  // Fresh visit with no filter, choose the saved view.
  await page.goto("/directory/companies?industry=Retail");
  await expect(table.getByRole("link", { name: "Shop Ltd" })).toBeVisible();
  await page.getByRole("button", { name: "Views", exact: true }).click();
  await page.getByRole("menuitem", { name: "Logistics clients" }).click();
  await expect(page).toHaveURL(/industry=Logistics/);
  await expect(table.getByRole("link")).toHaveCount(1);
  await expect(page.getByRole("combobox", { name: "Industry" })).toHaveText("Logistics");
  await expectNoSeriousA11yViolations(page);

  // Rename, then delete.
  await page.getByRole("button", { name: "Logistics clients" }).click();
  await page.getByRole("menuitem", { name: "Manage views…" }).click();
  const manage = page.getByRole("dialog", { name: "Manage views…" });
  await manage.getByLabel("View name").fill("Docks");
  await manage.getByRole("button", { name: "Rename" }).click();
  // Radix Toast also renders an announcer copy ("Notifications View renamed") that can count as visible; exact match skips it.
  await expect(page.getByText("View renamed", { exact: true }).filter({ visible: true })).toBeVisible();
  await manage.getByRole("button", { name: "Close" }).click();
  await expect(manage).toBeHidden();
  await expect(page.getByRole("button", { name: "Docks" })).toBeVisible();
  await page.getByRole("button", { name: "Docks" }).click();
  await page.getByRole("menuitem", { name: "Manage views…" }).click();
  await page.getByRole("dialog", { name: "Manage views…" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("View deleted", { exact: true }).filter({ visible: true })).toBeVisible();
});
