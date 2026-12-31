import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { clickAuth, PASSWORD, signUpAndLogIn } from "./helpers/auth";
import { openPalette } from "./helpers/palette";
import { addMember } from "./helpers/qa-member";

async function newDeal(page: Page, name: string) {
  await page.goto("/crm/deals?new=1");
  const dialog = page.getByRole("dialog", { name: "New deal" });
  await dialog.getByLabel("Name", { exact: true }).fill(name);
  await dialog.getByRole("button", { name: "Create deal", exact: true }).click();
  await expect(page).toHaveURL(/\/crm\/deals\/[0-9a-f-]{36}$/);
}

/** Tab to `target`, so the flow proves the keyboard can reach it. */
async function tabTo(page: Page, target: Locator) {
  await expect(async () => {
    await page.keyboard.press("Tab");
    await expect(target).toBeFocused({ timeout: 100 });
  }).toPass();
}

/** Keyboard only: open the picker, search, take the deal. */
async function linkDeal(page: Page, dialog: Locator, name: string) {
  const linked = dialog.getByRole("combobox", { name: "Linked to" });
  await tabTo(page, linked);
  await page.keyboard.press("Enter");
  await page.keyboard.type(name.slice(0, 7));
  await expect(page.getByRole("option", { name: `${name} (Deal)` })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(linked).toHaveText(`${name} (Deal)`);
}

test("an owner creates a task for a member, who creates their own", async ({ page, browser }) => {
  test.slow(); // two accounts and two browsers
  const owner = await signUpAndLogIn(page, "TaskNew");
  const member = await addMember(page, browser, "Mo Member");
  await newDeal(page, "Initech expansion");

  // 1. Empty list: two ways in. Keyboard only from here to the saved task.
  await page.goto("/crm/tasks");
  await expect(page.getByRole("button", { name: "New task" })).toHaveCount(2);
  const opener = page.getByRole("button", { name: "New task" }).first();
  await opener.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "New task" });
  const save = dialog.getByRole("button", { name: "Save" });
  await expect(dialog.getByLabel("Title")).toBeFocused();
  await page.keyboard.type("Send the quote");
  await expect(save).toBeDisabled(); // no record yet
  await linkDeal(page, dialog, "Initech expansion");
  const assignee = dialog.getByRole("combobox", { name: "Assigned to" });
  await tabTo(page, assignee);
  await page.keyboard.press("Enter");
  await page.keyboard.type("Mo Mem");
  await page.keyboard.press("Enter");
  await expect(assignee).toHaveText("Mo Member");
  await tabTo(page, save);
  await page.keyboard.press("Enter");
  await expect(page.getByText("Task created for Mo Member", { exact: true })).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();

  // 2. ?new=1 keeps the other filters when the form closes.
  await page.goto("/crm/tasks?owner=any&new=1");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/crm\/tasks\?owner=any$/);
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("table")).toContainText("Send the quote");

  // 3. The member sees it, has no assignee field, and adds one for themselves at phone width.
  const context = await browser.newContext();
  const theirs = await context.newPage();
  await theirs.goto("/login");
  await theirs.getByLabel("Work email").fill(member.email);
  await theirs.getByLabel("Password").fill(PASSWORD);
  await clickAuth(theirs, "Log in");
  await expect(theirs).toHaveURL(/\/$/);
  // The invitation flow signed them up with an organization of their own: switch to the owner's, at full width.
  await theirs.setViewportSize({ width: 1280, height: 800 });
  await theirs.getByRole("button", { name: /^Organization: / }).click();
  await theirs.getByRole("menuitemradio", { name: owner.orgName }).click();
  await expect(theirs.getByRole("button", { name: `Organization: ${owner.orgName}` })).toBeVisible();
  await theirs.setViewportSize({ width: 375, height: 800 });
  await theirs.goto("/crm/tasks");
  await expect(theirs.getByRole("table")).toContainText("Send the quote");
  const fits = () => theirs.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  expect(await fits()).toBe(true);
  await theirs.getByRole("button", { name: "New task" }).click();
  const own = theirs.getByRole("dialog", { name: "New task" });
  await expect(own.getByLabel("Title")).toBeFocused();
  await expect(own.getByRole("combobox", { name: "Assigned to" })).toHaveCount(0);
  await theirs.keyboard.type("Prepare the demo");
  await linkDeal(theirs, own, "Initech expansion");
  expect(await fits()).toBe(true);
  await expectNoSeriousA11yViolations(theirs);
  await own.getByRole("button", { name: "Save" }).click();
  await expect(theirs.getByText("Task created", { exact: true })).toBeVisible();
  await expect(theirs.getByRole("table")).toContainText("Prepare the demo");

  // 4. Calendar: today in the month view, the shown day in the week view.
  await theirs.goto("/crm/tasks/calendar");
  await theirs.getByRole("button", { name: "New task", exact: true }).click();
  await expect(own.getByLabel("Due date")).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await theirs.keyboard.press("Escape");
  await expect(theirs.getByRole("button", { name: "New task", exact: true })).toBeFocused();
  await theirs.goto("/crm/tasks/calendar?view=week&day=2027-03-10");
  expect(await fits()).toBe(true);
  await theirs.getByRole("button", { name: "New task", exact: true }).click();
  await expect(own.getByLabel("Due date")).toHaveValue("2027-03-10");
  await context.close();
});

test("Ctrl+K opens the new task form", async ({ page }) => {
  await signUpAndLogIn(page, "TaskPalette");
  await openPalette(page, "New task");
  await page.getByRole("option", { name: "New task" }).click();
  await expect(page).toHaveURL(/\/crm\/tasks\?new=1$/);
  await expect(page.getByRole("dialog", { name: "New task" })).toBeVisible();
});
