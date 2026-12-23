import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { signUpAndLogIn } from "./helpers/auth";
import { openPalette } from "./helpers/palette";

async function addCompany(page: Page, name: string) {
  await page.getByRole("button", { name: "New company" }).click();
  const dialog = page.getByRole("dialog", { name: "New company" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
}

test("⌘K finds a company and opens it", async ({ page }) => {
  await signUpAndLogIn(page, "Search");
  await page.goto("/directory/companies");
  await addCompany(page, "Zephyr Labs");
  await openPalette(page, "zeph");
  await expect(page.getByRole("option", { name: /Zephyr Labs/ })).toBeVisible();
  const results = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
  expect(results.violations).toEqual([]);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/directory\/companies\//);
  await expect(page.getByRole("heading", { name: "Zephyr Labs" })).toBeVisible();
  // Reopening starts clean: first option highlighted so Enter works at once.
  await openPalette(page, "");
  await expect(page.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
});

test("⌘K with one character shows commands only", async ({ page }) => {
  await signUpAndLogIn(page, "Search1");
  await page.goto("/directory/companies");
  await addCompany(page, "Zephyr Labs");
  await openPalette(page, "z");
  await expect(page.getByRole("combobox", { name: "Search commands and records" })).toHaveValue("z");
  await page.waitForTimeout(400); // past the 200 ms debounce, so a missing 2-character gate would show
  await expect(page.getByRole("option", { name: /Zephyr/ })).toHaveCount(0);
});
