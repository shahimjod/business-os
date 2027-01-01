import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";

test("the + menu in the top bar: create a company from another page, keyboard, axe", async ({ page }) => {
  await signUpAndLogIn(page, "PlusMenu");
  const plus = page.getByRole("button", { name: "Create", exact: true });
  await plus.click();
  await expect(page.getByRole("menuitem")).toHaveText(["New company", "New person", "New deal", "New task"]);
  await expectNoSeriousA11yViolations(page);
  await page.keyboard.press("Escape");
  await expect(plus).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "New company" })).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "New company" });
  await dialog.getByLabel("Name").fill("Plus Ltd");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("table", { name: "Companies" }).getByRole("link", { name: "Plus Ltd" })).toBeVisible();
});
