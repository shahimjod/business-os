import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { fillSignup, signUpAndLogIn, uniqueStamp, verifyAndLogIn } from "./helpers/auth";
import { latestEmailTo } from "./helpers/mailpit";

const toast = (page: Page, text: string) => page.getByText(text).filter({ visible: true }).first(); // Radix duplicates toast text in an announcer

const row = (page: Page, label: string) => page.getByRole("row").filter({ has: page.getByRole("cell", { name: label, exact: true }) });

async function openForm(page: Page) {
  await page.getByRole("button", { name: "New field" }).click();
  const dialog = page.getByRole("dialog", { name: "New field" });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function chooseType(page: Page, type: string) {
  await page.getByRole("dialog").getByRole("combobox", { name: "Type" }).click();
  await page.getByRole("option", { name: type, exact: true }).click();
}

async function menu(page: Page, label: string, item: string) {
  await page.getByRole("button", { name: `Actions: ${label}` }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

/** Holds back the list's next refresh until the returned function is called. */
async function holdRefresh(page: Page) {
  let open!: () => void;
  const held = new Promise<void>((resolve) => (open = resolve));
  const url = /settings\/custom-fields/;
  await page.route(url, async (route) => {
    if (route.request().method() === "GET") await held;
    await route.continue();
  });
  return async () => {
    open();
    await page.unrouteAll({ behavior: "wait" });
  };
}

const labels = (page: Page) => page.getByRole("row").locator("td:first-child .font-medium");

test("admin manages custom fields; a viewer is forbidden", async ({ page, browser }) => {
  await signUpAndLogIn(page, "Fields");
  await page.goto("/settings/custom-fields");
  await expect(page.getByRole("heading", { name: "Custom fields", level: 1 })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Companies" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("No custom fields yet").filter({ visible: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // Text field. An empty label is the server's error, shown in the form.
  let dialog = await openForm(page);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("This field is required.")).toBeVisible();
  await dialog.getByLabel("Label").fill("Account tier");
  await dialog.getByLabel("Help text").fill("Internal ranking");
  await dialog.getByLabel("Required").check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(toast(page, "Field created")).toBeVisible();
  await expect(row(page, "Account tier").getByRole("cell", { name: "Text", exact: true })).toBeVisible();
  await expect(row(page, "Account tier").getByRole("cell", { name: "Yes", exact: true })).toBeVisible();
  await expect(row(page, "Account tier").getByRole("cell", { name: "Active", exact: true })).toBeVisible();

  // A second field with the same label is refused.
  dialog = await openForm(page);
  await dialog.getByLabel("Label").fill(" account TIER ");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Another active field already has this label");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();

  // Select field with two options.
  dialog = await openForm(page);
  await dialog.getByLabel("Label").fill("Region");
  await chooseType(page, "Select");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Give every option a name");
  // An error belongs to the type it was raised for.
  await chooseType(page, "Text");
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await chooseType(page, "Select");
  // At 100 options the dialog says why, and removing one gives focus back to "Add option".
  const add = dialog.getByRole("button", { name: "Add option" });
  for (let i = 1; i < 100; i++) await add.click();
  await expect(add).toBeDisabled();
  await expect(dialog.getByText("A field holds at most 100 options")).toBeVisible();
  await dialog.getByRole("button", { name: "Remove option 100" }).click();
  await expect(add).toBeFocused();
  for (let i = 99; i > 1; i--) await dialog.getByRole("button", { name: `Remove option ${i}` }).click();
  await dialog.getByLabel("Option 1", { exact: true }).fill("x".repeat(100));
  await expect(dialog.getByText("A label holds at most 100 characters.")).toBeVisible();
  await dialog.getByLabel("Option 1", { exact: true }).fill("North");
  await dialog.getByRole("button", { name: "Add option" }).click();
  await expect(dialog.getByLabel("Option 2", { exact: true })).toBeFocused();
  await dialog.getByLabel("Option 2", { exact: true }).fill("South");
  await expectNoSeriousA11yViolations(page);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(row(page, "Region").getByRole("cell", { name: "Select", exact: true })).toBeVisible();

  // Number field: a bad range is shown in the form.
  dialog = await openForm(page);
  await dialog.getByLabel("Label").fill("Seats");
  await chooseType(page, "Number");
  await dialog.getByLabel("Minimum").fill("10");
  await dialog.getByLabel("Maximum").fill("abc");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Enter a number, such as 10 or 2.5.")).toBeVisible();
  await dialog.getByLabel("Maximum").fill("5");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Minimum must not be greater than maximum");
  await dialog.getByLabel("Maximum").fill("50");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  // Edit: label and options; the type is locked and a saved option is archived, not removed.
  await menu(page, "Region", "Edit");
  dialog = page.getByRole("dialog", { name: "Edit field" });
  await expect(dialog.getByRole("combobox", { name: "Type" })).toBeDisabled();
  await dialog.getByLabel("Label").fill("Sales region");
  await dialog.getByRole("button", { name: "Archive option South" }).click();
  await expect(dialog.getByRole("button", { name: "Restore option South" })).toBeVisible();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(toast(page, "Field saved")).toBeVisible();
  await expect(row(page, "Sales region")).toBeVisible();
  await menu(page, "Sales region", "Edit");
  await expect(page.getByRole("button", { name: "Restore option South" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("button", { name: "Actions: Sales region" })).toBeFocused();

  // Another tab changes the field while this dialog is open: the save is refused and the list refreshes.
  await menu(page, "Sales region", "Edit");
  dialog = page.getByRole("dialog", { name: "Edit field" });
  const second = await page.context().newPage();
  await second.goto("/settings/custom-fields");
  await menu(second, "Sales region", "Edit");
  const theirs = second.getByRole("dialog");
  await theirs.getByLabel("Option 1", { exact: true }).fill("Northern");
  await theirs.getByLabel("Required").check();
  await theirs.getByRole("button", { name: "Save" }).click();
  await expect(theirs).toBeHidden();
  await second.close();
  await dialog.getByLabel("Help text").fill("Mine");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Somebody else changed this field");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(row(page, "Sales region").getByRole("cell", { name: "Yes", exact: true })).toBeVisible();
  await menu(page, "Sales region", "Edit");
  await expect(page.getByRole("dialog").getByLabel("Option 1", { exact: true })).toHaveValue("Northern");
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();

  // Reorder keeps keyboard focus on the moved row.
  await expect(labels(page)).toHaveText(["Account tier", "Sales region", "Seats"]);
  await expect(page.getByRole("button", { name: "Move up: Account tier" })).toBeDisabled();
  await page.getByRole("button", { name: "Move down: Account tier" }).focus();
  await page.keyboard.press("Enter");
  await expect(labels(page)).toHaveText(["Sales region", "Account tier", "Seats"]);
  await expect(page.getByRole("button", { name: "Move down: Account tier" })).toBeFocused();

  // Until the refreshed list arrives, an edit would start from the old version: Edit waits, focus stays.
  const moved = page.getByRole("button", { name: "Move down: Account tier" });
  let release = await holdRefresh(page);
  await page.keyboard.press("Enter");
  await expect(moved).toHaveAttribute("aria-disabled", "true");
  await expect(moved).toBeFocused();
  // The menu of a row that does not move stays open when the list arrives.
  await page.getByRole("button", { name: "Actions: Sales region" }).click();
  await expect(page.getByRole("menuitem", { name: "Edit" })).toBeDisabled();
  await release();
  await expect(labels(page)).toHaveText(["Sales region", "Seats", "Account tier"]);
  await expect(page.getByRole("menuitem", { name: "Edit" })).toBeEnabled();
  await expect(page.getByRole("menu")).toBeFocused();
  // Not Escape: a toast that appeared after the menu would take it.
  await page.getByRole("heading", { name: "Custom fields", level: 1 }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);

  // The menu of a row that moves stays with its field: it never passes to the field that takes its place.
  release = await holdRefresh(page);
  await page.getByRole("button", { name: "Move up: Account tier" }).click();
  await expect(page.getByRole("button", { name: "Move up: Account tier" })).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("button", { name: "Actions: Account tier" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await release();
  await expect(page.getByRole("menuitem", { name: "Edit" })).toBeEnabled();
  await expect(page.getByRole("menu")).toBeFocused();
  await expect(page.getByRole("button", { name: "Actions: Account tier", includeHidden: true })).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("heading", { name: "Custom fields", level: 1 }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(labels(page)).toHaveText(["Sales region", "Account tier", "Seats"]);

  // Archive (with Undo), then restore from the row menu.
  await menu(page, "Seats", "Archive");
  await expect(toast(page, "Seats archived. Saved values are kept.")).toBeVisible();
  await expect(row(page, "Seats")).toContainText("Archived");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(row(page, "Seats")).toContainText("Active");
  await menu(page, "Seats", "Archive");
  await expect(row(page, "Seats")).toContainText("Archived");
  await expect(page.getByRole("button", { name: "Move down: Seats" })).toHaveCount(0);
  await menu(page, "Seats", "Restore");
  await expect(row(page, "Seats")).toContainText("Active");
  await expectNoSeriousA11yViolations(page);

  // People have their own list.
  await page.getByRole("tab", { name: "People" }).click();
  await expect(page.getByText("No custom fields yet").filter({ visible: true })).toBeVisible();

  // A viewer cannot open the page.
  const email = `e2e-fields-${uniqueStamp()}@example.com`;
  await page.goto("/settings/members?invite=1");
  const invite = page.getByRole("dialog", { name: "Invite member" });
  await invite.getByLabel("Email").fill(email);
  await invite.getByRole("button", { name: "Send invitation" }).click();
  await expect(invite).toBeHidden();
  const link = (await latestEmailTo(email)).links.find((l) => /\/invite\/[A-Za-z0-9_-]+$/.test(l));
  const context = await browser.newContext();
  const viewer = await context.newPage();
  await viewer.goto(link!);
  await viewer.getByRole("link", { name: "Create an account" }).click();
  await fillSignup(viewer, { name: "Vera Viewer", email, orgName: `Own ${uniqueStamp()}` });
  await verifyAndLogIn(viewer, email);
  await expect(viewer).toHaveURL(/\/invite\//);
  await viewer.getByRole("button", { name: "Accept invitation" }).click();
  await expect(viewer).toHaveURL(/\/$/);
  await page.goto("/settings/members");
  await page.getByRole("combobox", { name: "Role for Vera Viewer" }).click();
  await page.getByRole("option", { name: "Viewer" }).click();
  await expect(page.getByRole("combobox", { name: "Role for Vera Viewer" })).toContainText("Viewer");
  await viewer.goto("/settings/custom-fields");
  await expect(viewer.getByText("You do not have access to this page")).toBeVisible();
  await expect(viewer.getByRole("link", { name: "Custom fields" })).toHaveCount(0);
  await context.close();
});
