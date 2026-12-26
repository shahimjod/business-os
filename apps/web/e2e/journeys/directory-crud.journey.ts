import { uniqueStamp } from "../helpers/auth";
import { expect, openCompany, test } from "./fixtures";

// Discovered by the orbit-qa agent 2026-12-21: company create (with validation), read, update, archive, restore.
test("directory: company CRUD as owner", async ({ page, loginAs }) => {
  const name = `QA Journey ${uniqueStamp()}`;
  await loginAs("owner");
  await page.goto("/directory/companies");
  await expect(page.getByRole("heading", { name: "Companies", level: 1 })).toBeVisible();

  // Create: an invalid website is rejected in the dialog, a valid one saves.
  await page.getByRole("button", { name: "New company" }).click();
  const dialog = page.getByRole("dialog", { name: "New company" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Website").fill("not a url");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Enter a web address such as example.com.")).toBeVisible();
  await dialog.getByLabel("Website").fill("https://qa-journey.example");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  // Read: search finds it, the record page shows the saved values.
  await page.getByRole("searchbox", { name: "Search" }).fill(name);
  const table = page.getByRole("table", { name: "Companies" });
  await expect(table.getByRole("link")).toHaveCount(1);
  await openCompany(page, name);
  await expect(page.getByText("https://qa-journey.example")).toBeVisible();

  // Update: edit the phone; the timeline records the change.
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("textbox", { name: "Phone" }).fill("+1 555 0100");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Company saved", { exact: true })).toBeVisible();
  await expect(page.getByText("+1 555 0100")).toBeVisible();
  await expect(page.getByText("Changed: Phone")).toBeVisible();

  // Archive, then restore.
  await page.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByRole("button", { name: "Restore" })).toBeVisible();
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByRole("button", { name: "Archive" })).toBeVisible();
});
