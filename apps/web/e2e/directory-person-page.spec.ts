import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";

// Relies on the create dialogs of the companies and people lists (lanes C1/C3): "New company" / "New person".
test("person record page: summary, edit, company link, archive and restore", async ({ page }) => {
  await signUpAndLogIn(page, "PersonPage");

  await page.goto("/directory/companies");
  await page.getByRole("button", { name: "New company" }).click();
  const companyDialog = page.getByRole("dialog", { name: "New company" });
  await companyDialog.getByLabel("Name").fill("Acme Robotics");
  await companyDialog.getByRole("button", { name: "Save" }).click();
  await expect(companyDialog).toBeHidden();

  await page.goto("/directory/people");
  await page.getByRole("button", { name: "New person" }).click();
  const personDialog = page.getByRole("dialog", { name: "New person" });
  await personDialog.getByLabel("First name").fill("Ada");
  await personDialog.getByLabel("Last name").fill("Lovelace");
  await personDialog.getByLabel("Job title").fill("Engineer");
  await personDialog.getByRole("combobox", { name: /^Company/ }).click();
  await page.getByRole("option", { name: "Acme Robotics" }).click();
  await personDialog.getByRole("button", { name: "Create person" }).click();
  await expect(personDialog).toBeHidden();
  await page.getByRole("link", { name: "Lovelace, Ada" }).first().click();

  // Summary shows job title and company.
  await expect(page.getByRole("heading", { name: "Ada Lovelace", level: 1 })).toBeVisible();
  const header = page.locator("header").filter({ has: page.getByRole("heading", { name: "Ada Lovelace", level: 1 }) });
  await expect(header).toContainText("Engineer");
  await expect(header).toContainText("Acme Robotics");
  await expectNoSeriousA11yViolations(page);

  // Edit email: invalid shows a field error, valid persists across reload.
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Email").filter({ visible: true }).fill("not-an-email");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();
  await page.getByLabel("Email").filter({ visible: true }).fill("ada@example.com");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Changes saved").first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole("main")).toContainText("ada@example.com");

  // Archive then restore.
  await page.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByText("Archived", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit" })).toBeHidden();
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByRole("button", { name: "Edit" })).toBeVisible();

  // Company link opens the company page.
  await page.getByRole("link", { name: "Acme Robotics" }).first().click();
  await expect(page).toHaveURL(/\/directory\/companies\/[0-9a-f-]{36}$/);
});
