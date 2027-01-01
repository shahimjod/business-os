import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";

// Written against the C1 list page: a "New company" button opening a dialog with Name, and rows linking to the record.
test("company record: edit, people, archive, activity", async ({ page }) => {
  await signUpAndLogIn(page, "CompanyPage");
  const name = `Acme ${Date.now()}`;

  await page.goto("/directory/companies");
  await page.getByRole("button", { name: "New company" }).click();
  const create = page.getByRole("dialog", { name: "New company" });
  await create.getByLabel("Name").fill(name);
  await create.getByRole("button", { name: /^(Save|Create)/ }).click();
  await page.getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // Edit: invalid website, then a valid domain that survives a reload and shows in the summary.
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Website").filter({ visible: true }).fill("ftp://x");
  await page.getByLabel("Domain").filter({ visible: true }).fill("acme-e2e.com");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Enter a web address such as example.com.")).toBeVisible();
  await page.getByLabel("Website").filter({ visible: true }).fill("https://acme-e2e.com");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Company saved").first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole("main")).toContainText("acme-e2e.com");

  // People card: add, then View all.
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add person" });
  await dialog.getByLabel("First name").fill("Ada");
  await dialog.getByLabel("Last name").fill("Lovelace");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("list", { name: "People at this company" })).toContainText("Ada Lovelace");
  await page.getByRole("link", { name: "View all", exact: true }).click();
  await expect(page).toHaveURL(/\/directory\/people\?company=[0-9a-f-]{36}/);
  await page.goBack();

  // Archive and restore.
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.getByText("Archived", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByText("Archived", { exact: true })).toBeHidden();

  // Activity shows the edit.
  await expect(page.getByRole("list", { name: "Activity history" })).toContainText("updated this record");
  await expectNoSeriousA11yViolations(page);
});
