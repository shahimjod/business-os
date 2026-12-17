import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";

test("tax rates are isolated between organizations", async ({ page, browser }) => {
  await signUpAndLogIn(page, "TenantA");
  await page.goto("/settings/tax-rates");
  await expect(page.getByRole("heading", { name: "Tax rates", exact: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  const newButton = page.getByRole("button", { name: "New tax rate" });
  await newButton.click();
  const sheet = page.getByRole("dialog", { name: "New tax rate" });
  await expect(sheet).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await sheet.getByLabel("Name").fill("VAT A 20%");
  await sheet.getByLabel("Rate (%)").fill("20");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(newButton).toBeFocused();
  const table = page.getByRole("table");
  await expect(table).toContainText("VAT A 20%");
  await expect(table).toContainText("20%");

  const edit = page.getByRole("button", { name: "Edit VAT A 20%" });
  const id = await edit.getAttribute("data-id");
  expect(id).toMatch(/^[0-9a-f-]{36}$/);

  // The owner's deep link opens the edit sheet.
  await page.goto(`/settings/tax-rates/${id}`);
  const editSheet = page.getByRole("dialog", { name: "Edit tax rate" });
  await expect(editSheet).toBeVisible();
  await expect(editSheet.getByLabel("Name")).toHaveValue("VAT A 20%");
  await expect(editSheet.getByLabel("Rate (%)")).toHaveValue("20");

  // Another organization sees none of it, and A's id is not found there.
  const bContext = await browser.newContext();
  const b = await bContext.newPage();
  await signUpAndLogIn(b, "TenantB");
  await b.goto("/settings/tax-rates");
  await expect(b.getByRole("heading", { name: "Tax rates", exact: true })).toBeVisible();
  await expect(b.getByRole("main")).not.toContainText("VAT A");
  await b.goto(`/settings/tax-rates/${id}`);
  await expect(b.getByRole("heading", { name: "Not found" })).toBeVisible();
  // notFound() ran (not a plain render): Next marks the response noindex. The status stays 200 because the
  // Cache Components shell has already streamed (Next 16 docs, loading.md "Status codes").
  await expect(b.locator('meta[name="robots"][content*="noindex"]')).not.toHaveCount(0);
  await expect(b.getByRole("main")).not.toContainText("VAT A");
  await bContext.close();
});
