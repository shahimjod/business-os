import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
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

/** An invited member in their own browser, inside the owner's organization (signing up gave them one of their own too). */
async function signInAt(browser: Browser, email: string, orgName: string) {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await clickAuth(page, "Log in");
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole("button", { name: /^Organization: / }).click();
  await page.getByRole("menuitemradio", { name: orgName }).click();
  await expect(page.getByRole("button", { name: `Organization: ${orgName}` })).toBeVisible();
  return page;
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
  await expect(linked).toContainText(`${name} (Deal) · `); // then the stage
}

test("an admin creates a task for a member, who creates their own", async ({ page, browser }) => {
  test.setTimeout(360_000); // three accounts and browsers
  const owner = await signUpAndLogIn(page, "TaskNew");
  const member = await addMember(page, browser, "Mo Member");
  const second = await addMember(page, browser, "Ann Admin");
  await page.goto("/settings/members");
  await page.getByRole("combobox", { name: `Role for ${second.name}` }).click();
  await page.getByRole("option", { name: "Admin" }).click();
  await expect(page.getByText("Role changed to Admin").first()).toBeVisible();
  await newDeal(page, "Initech expansion");
  const admin = await signInAt(browser, second.email, owner.orgName);

  // 1. Empty list: two ways in. Keyboard only from here to the saved task.
  await admin.goto("/crm/tasks");
  await expect(admin.getByRole("button", { name: "New task" })).toHaveCount(2);
  const header = admin.getByRole("button", { name: "New task" }).first();
  const opener = admin.getByRole("button", { name: "New task" }).last(); // the empty list's own button
  await opener.focus();
  await admin.keyboard.press("Enter");
  const dialog = admin.getByRole("dialog", { name: "New task" });
  const save = dialog.getByRole("button", { name: "Save" });
  await expect(dialog.getByLabel("Title")).toBeFocused();
  await admin.keyboard.type("Send the quote");
  await expect(save).toBeDisabled(); // no record yet
  await linkDeal(admin, dialog, "Initech expansion");
  const assignee = dialog.getByRole("combobox", { name: "Assigned to" });
  await tabTo(admin, assignee);
  await admin.keyboard.press("Enter");
  await admin.keyboard.type("Mo Mem");
  await admin.keyboard.press("Enter");
  await expect(assignee).toHaveText("Mo Member");
  await tabTo(admin, save);
  await admin.keyboard.press("Enter");
  await expect(admin.getByText("Task created for Mo Member", { exact: true })).toBeVisible();
  await expect(dialog).toBeHidden();
  // The empty list's button leaves once a task shows, so a save hands the focus to the one that stays.
  await expect(header).toBeFocused();

  // 2. ?new=1 keeps the other filters when the form closes.
  await admin.goto("/crm/tasks?owner=any&new=1");
  await expect(dialog.getByLabel("Title")).toBeFocused(); // Escape is heard only from then on
  await admin.keyboard.press("Escape");
  await expect(admin).toHaveURL(/\/crm\/tasks\?owner=any$/);
  await expect(dialog).toBeHidden();
  await expect(admin.getByRole("table")).toContainText("Send the quote");

  // 3. The member sees it, has no assignee field, and adds one for themselves at phone width.
  const theirs = await signInAt(browser, member.email, owner.orgName);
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
  await expect(own.getByLabel("Title")).toBeFocused();
  await theirs.keyboard.press("Escape");
  await expect(theirs.getByRole("button", { name: "New task", exact: true })).toBeFocused();
  await theirs.goto("/crm/tasks/calendar?view=week&day=2027-03-10");
  expect(await fits()).toBe(true);
  await theirs.getByRole("button", { name: "New task", exact: true }).click();
  await expect(own.getByLabel("Due date")).toHaveValue("2027-03-10");

  // 5. The member's activity has their own actions, not the admin's.
  await theirs.goto("/activity");
  await expect(theirs.getByRole("heading", { name: "My activity", level: 1 })).toBeVisible();
  const rows = theirs.getByRole("main").getByRole("listitem");
  await expect(rows.filter({ hasText: "Mo Member" }).first()).toBeVisible();
  await expect(rows.filter({ hasNotText: "Mo Member" })).toHaveCount(0);
  await theirs.context().close();
  await admin.context().close();
});

test("a long list of records scrolls, and the arrow keys keep the active one in view", async ({ page }) => {
  test.setTimeout(240_000);
  await signUpAndLogIn(page, "TaskPick");
  // More rows than the list is high: five companies and three people (search returns up to five of each kind).
  for (const [list, button, field, count] of [["companies", "New company", "Name", 5], ["people", "New person", "First name", 3]] as const) {
    for (let n = 1; n <= count; n++) {
      await page.goto(`/directory/${list}?new=1`);
      const create = page.getByRole("dialog", { name: button });
      await create.getByLabel(field).fill(`Zeta ${n}`);
      await create.getByRole("button", { name: /^(Save|Create)/ }).click();
      await expect(create).toBeHidden();
    }
  }
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/crm/tasks?new=1");
  const dialog = page.getByRole("dialog", { name: "New task" });
  await dialog.getByRole("combobox", { name: "Linked to" }).click();
  await page.keyboard.type("Zeta");
  const options = page.getByRole("option");
  await expect(options).toHaveCount(8);
  const listbox = page.getByRole("listbox");
  expect(await listbox.evaluate((el) => el.clientHeight <= 240 && el.scrollHeight > el.clientHeight)).toBe(true);
  await expect(options.last()).not.toBeInViewport({ ratio: 0.9 });
  for (let n = 0; n < 7; n++) await page.keyboard.press("ArrowDown");
  await expect(options.last()).toHaveAttribute("aria-selected", "true");
  await expect(options.last()).toBeInViewport({ ratio: 0.9 });
  // The wheel reaches it too: the list sits outside the modal dialog, which blocks scrolling elsewhere.
  await listbox.evaluate((el) => (el.scrollTop = 0));
  await listbox.hover();
  await page.mouse.wheel(0, 200);
  await expect.poll(() => listbox.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
});

test("Ctrl+K opens the new task form", async ({ page }) => {
  await signUpAndLogIn(page, "TaskPalette");
  await openPalette(page, "New task");
  await page.getByRole("option", { name: "New task" }).click();
  await expect(page).toHaveURL(/\/crm\/tasks\?new=1$/);
  await expect(page.getByRole("dialog", { name: "New task" })).toBeVisible();
});
