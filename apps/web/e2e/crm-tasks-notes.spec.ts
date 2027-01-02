import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";

// Tenant default time zone is UTC, so expected dates are computed in UTC, never in runner-local time.
const utcDay = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

async function addTask(page: Page, title: string, due: string) {
  await page.getByRole("button", { name: "New task", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New task" });
  await dialog.getByLabel("Title", { exact: true }).fill(title);
  await dialog.getByLabel("Due date", { exact: true }).fill(due);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("list", { name: "Tasks", exact: true }).getByText(title, { exact: true })).toBeVisible();
}

test("tasks and notes: add on records, complete, calendar, home, a11y", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); // md+ so the month table renders
  await signUpAndLogIn(page, "TasksNotes");
  const today = utcDay(0);
  const soon = utcDay(3);
  const timeline = page.getByRole("list", { name: "Activity history" });

  // 1. Company "Globex": sections rail, note, timeline.
  await page.goto("/directory/companies");
  await page.getByRole("button", { name: "New company" }).click();
  const create = page.getByRole("dialog", { name: "New company" });
  await create.getByLabel("Name").fill("Globex");
  await create.getByRole("button", { name: /^(Save|Create)/ }).click();
  await page.getByRole("link", { name: "Globex", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Globex", level: 1 })).toBeVisible();
  const companyUrl = page.url();
  const rail = page.getByRole("navigation", { name: "Sections" });
  await expect(rail.getByRole("link", { name: /^Notes/ })).toBeVisible();
  await expect(rail.getByRole("link", { name: /^Tasks/ })).toBeVisible();

  await page.getByLabel("Note", { exact: true }).fill("Called, wants a demo");
  await page.getByRole("button", { name: "Add note", exact: true }).click();
  const notes = page.getByRole("list", { name: "Notes", exact: true });
  await expect(notes.getByText("Called, wants a demo", { exact: true })).toBeVisible();
  await expect(timeline).toContainText("added a note");
  await expectNoSeriousA11yViolations(page);

  // 2. Task due today; the rail count becomes 1.
  await addTask(page, "Send proposal", today);
  await expect(rail.getByRole("link", { name: /^Tasks\s*1$/ })).toBeVisible();
  await expect(timeline).toContainText("added a task");
  await expectNoSeriousA11yViolations(page);

  // 3. Deal "Globex renewal" with a task due in 3 days.
  await page.goto("/crm/deals?new=1");
  const dealDialog = page.getByRole("dialog", { name: "New deal" });
  await dealDialog.getByRole("textbox", { name: "Name", exact: true }).fill("Globex renewal");
  await dealDialog.getByRole("button", { name: "Create deal", exact: true }).click();
  await expect(page).toHaveURL(/\/crm\/deals\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Globex renewal", level: 1 })).toBeVisible();
  await addTask(page, "Follow up", soon);

  // 4. My tasks: both listed, soonest first; completing removes it from open and shows under done.
  await page.goto("/crm/tasks");
  const rows = page.getByRole("table").getByRole("row");
  await expect(rows.nth(1)).toContainText("Send proposal");
  await expect(rows.nth(2)).toContainText("Follow up");
  await page.getByRole("checkbox", { name: "Mark Send proposal done" }).check();
  await expect(page.getByRole("table").getByText("Send proposal", { exact: true })).toBeHidden();
  await expect(page.getByRole("table").getByText("Follow up", { exact: true })).toBeVisible();
  await page.goto("/crm/tasks?status=done");
  await expect(page.getByRole("table").getByText("Send proposal", { exact: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // 5. Calendar: month caption, task cell, today marker; week view with keyboard paging.
  await page.goto("/crm/tasks/calendar");
  const monthName = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(Date.parse(today));
  await expect(page.getByRole("table", { name: `Tasks due in ${monthName}` })).toBeVisible();
  await expect(page.locator('td[aria-current="date"]')).toHaveCount(1);
  await expect(page.locator('td[aria-current="date"] time')).toHaveAttribute("datetime", today);
  if (soon.slice(0, 7) !== today.slice(0, 7)) await page.getByRole("link", { name: "Next month", exact: true }).click();
  const cell = page.locator("td").filter({ has: page.locator(`time[datetime="${soon}"]`) });
  await expect(cell.getByRole("button", { name: "Follow up", exact: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await page.getByRole("link", { name: "Week", exact: true }).click();
  await expect(page).toHaveURL(/view=week/);
  await expect(page.locator('h2[aria-current="date"] time')).toHaveAttribute("datetime", today);
  const weekDay = (u: string) => page.locator(`time[datetime="${u}"]`);
  await expect(weekDay(today)).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.getByRole("link", { name: "Next week", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`day=${utcDay(7)}`));
  await expect(weekDay(utcDay(7))).toBeVisible();
  await page.getByRole("link", { name: "Previous week", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`day=${today}`));
  await expect(weekDay(today)).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // 6. Home card: only the open task.
  await page.goto("/");
  const card = page.getByRole("region", { name: "My open tasks" });
  await expect(card.getByRole("link", { name: "Follow up", exact: true })).toBeVisible();
  await expect(card.getByText("Send proposal")).toHaveCount(0);

  // 7. Edit the note (timeline still shows it once), then archive it.
  await page.goto(companyUrl);
  await expect(page.getByRole("heading", { name: "Globex", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Edit note", exact: true }).click();
  await page.getByLabel("Edit note", { exact: true }).fill("Called, booked a demo");
  await page.getByRole("button", { name: "Save note", exact: true }).click();
  await expect(notes.getByText("Called, booked a demo", { exact: true })).toBeVisible();
  await expect(timeline.getByText("added a note")).toHaveCount(1);

  await page.getByRole("button", { name: "Archive note", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Archive this note?" });
  await confirm.getByRole("button", { name: "Archive note", exact: true }).click();
  await expect(page.getByText("Called, booked a demo")).toHaveCount(0);
  await expect(page.getByText("No notes yet")).toBeVisible();
  await expect(timeline.getByText("added a note")).toHaveCount(0);
});

test("an open task dialog stays with its task when the list changes under it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signUpAndLogIn(page, "TaskRows");
  await page.goto("/directory/companies");
  await page.getByRole("button", { name: "New company" }).click();
  const create = page.getByRole("dialog", { name: "New company" });
  await create.getByLabel("Name").fill("Initech");
  await create.getByRole("button", { name: /^(Save|Create)/ }).click();
  await page.getByRole("link", { name: "Initech", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Initech", level: 1 })).toBeVisible();
  // Distinct due dates fix the list order.
  for (const [i, title] of ["First", "Second", "Third", "Fourth"].entries()) await addTask(page, title, utcDay(i));

  await page.goto("/crm/tasks");
  const table = page.getByRole("table");
  await expect(table.getByRole("row")).toHaveCount(5);

  // Holds the list refresh (not the server action) until released, so a dialog can be opened in between.
  let release = () => {};
  let held = Promise.resolve();
  await page.route(
    (url) => url.pathname === "/crm/tasks",
    async (route) => {
      const h = route.request().headers();
      if (route.request().method() === "GET" && h["rsc"] && !h["next-router-prefetch"]) await held;
      await route.continue();
    },
  );
  const completeAndHoldRefresh = async (title: string) => {
    held = new Promise<void>((resolve) => (release = resolve));
    const refresh = page.waitForRequest((r) => new URL(r.url()).pathname === "/crm/tasks" && r.method() === "GET" && !!r.headers()["rsc"] && !r.headers()["next-router-prefetch"]);
    await page.getByRole("checkbox", { name: `Mark ${title} done` }).check();
    await refresh;
  };
  const openFromMenu = async (title: string, item: string) => {
    await expect(page.locator("[role=menu]")).toHaveCount(0); // the last one may still be animating out
    await page.getByRole("button", { name: `Actions: ${title}` }).click();
    await page.getByRole("menuitem", { name: item }).click();
  };

  const dialog = page.getByRole("dialog");

  // Closing a dialog returns focus to the row's menu button.
  const menuButton = page.getByRole("button", { name: "Actions: Second" });
  for (const item of ["Edit task", "Archive task"]) {
    await openFromMenu("Second", item);
    // The dialog hears Escape only once it is the top layer, a few frames after it shows: wait until the menu under it is gone.
    await expect(dialog).toBeVisible();
    await expect(page.locator("[role=menu]")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(menuButton).toBeFocused();
    await openFromMenu("Second", item);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(menuButton).toBeFocused();
  }

  // The list loses a row above the dialog's task: the dialog keeps its task.
  await completeAndHoldRefresh("First");
  await openFromMenu("Second", "Archive task");
  await expect(dialog.getByRole("paragraph")).toHaveText("Second");
  release();
  await expect(page.getByRole("checkbox", { name: "Mark First done", includeHidden: true })).toHaveCount(0);
  await expect(dialog.getByRole("paragraph")).toHaveText("Second");
  await dialog.getByRole("button", { name: "Archive task", exact: true }).click();
  await expect(table.getByText("Second", { exact: true })).toBeHidden();
  await expect(table.getByText("Third", { exact: true })).toBeVisible();
  // Its row is gone: focus stays in the list.
  await expect(table).toBeFocused();

  // The dialog's own task leaves the list: the dialog closes and does not move to the next task.
  await completeAndHoldRefresh("Third");
  await openFromMenu("Third", "Edit task");
  await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue("Third");
  release();
  await expect(page.getByRole("checkbox", { name: "Mark Third done", includeHidden: true })).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
  await expect(table).toBeFocused();
  await expect(table.getByText("Fourth", { exact: true })).toBeVisible();

  // Taking focus must not scroll: the user has scrolled the table out of view when its row leaves.
  await completeAndHoldRefresh("Fourth");
  await table.evaluate((el) => {
    const spacer = document.createElement("div");
    spacer.style.height = "3000px";
    el.parentElement!.after(spacer);
    spacer.scrollIntoView(false);
  });
  await expect(table).not.toBeInViewport();
  release();
  await expect(table).toBeFocused();
  await expect(table).not.toBeInViewport();
});

test("record page task dialogs return focus to what opened them", async ({ page, context }) => {
  await signUpAndLogIn(page, "TaskFocus");
  await page.goto("/directory/companies");
  await page.getByRole("button", { name: "New company" }).click();
  const create = page.getByRole("dialog", { name: "New company" });
  await create.getByLabel("Name").fill("Umbrella");
  await create.getByRole("button", { name: /^(Save|Create)/ }).click();
  await page.getByRole("link", { name: "Umbrella", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Umbrella", level: 1 })).toBeVisible();
  await addTask(page, "Alpha", utcDay(0));
  await addTask(page, "Beta", utcDay(1));
  await addTask(page, "Gamma", utcDay(2));

  const list = page.getByRole("list", { name: "Tasks", exact: true });
  const edit = list.getByRole("listitem").filter({ hasText: "Alpha" }).getByRole("button", { name: "Edit task" });
  const add = page.getByRole("button", { name: "New task", exact: true });
  const dialog = page.getByRole("dialog");
  for (const opener of [edit, add]) {
    await opener.click();
    // Shown is not yet listening for Escape; focus inside the dialog comes with that.
    await expect(dialog.getByLabel("Title")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    await opener.click();
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(opener).toBeFocused();
  }

  // The row leaves under its open dialog: focus goes to the section heading.
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByRole("checkbox", { name: "Mark Alpha done" }).check();
  await expect(other.getByRole("checkbox", { name: "Mark Alpha done" })).toHaveCount(0);
  await other.close();
  await page.bringToFront();
  let release = () => {};
  let held = new Promise<void>((resolve) => (release = resolve));
  const path = new URL(page.url()).pathname;
  const isRefresh = (url: URL, method: string, h: Record<string, string>) => url.pathname === path && method === "GET" && !!h["rsc"] && !h["next-router-prefetch"];
  await page.route((url) => url.pathname === path, async (route) => {
    if (isRefresh(new URL(route.request().url()), route.request().method(), route.request().headers())) await held;
    await route.continue();
  });
  const refresh = page.waitForRequest((r) => isRefresh(new URL(r.url()), r.method(), r.headers()));
  await page.getByRole("checkbox", { name: "Mark Beta done" }).check();
  await refresh;
  await edit.click();
  await expect(dialog).toBeVisible();
  release();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Tasks", level: 2, exact: true })).toBeFocused();

  // Someone else archives the record while the New task dialog is open: its button is gone, so the heading takes focus.
  const archiver = await context.newPage();
  await archiver.goto(page.url());
  await archiver.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(archiver.getByText("Archived", { exact: true })).toBeVisible();
  await archiver.close();
  await page.bringToFront();
  held = new Promise<void>((resolve) => (release = resolve));
  const reload = page.waitForRequest((r) => isRefresh(new URL(r.url()), r.method(), r.headers()));
  await page.getByRole("checkbox", { name: "Mark Gamma done" }).check();
  await reload;
  await add.click();
  await expect(dialog).toBeVisible();
  release();
  await expect(dialog).toHaveCount(0);
  await expect(add).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Tasks", level: 2, exact: true })).toBeFocused();
});

test("calendar: click a day to add, click a task to open, complete, edit and archive it; month, week and phone", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signUpAndLogIn(page, "TaskCalendar");
  await page.goto("/directory/companies?new=1");
  const create = page.getByRole("dialog", { name: "New company" });
  await create.getByLabel("Name").fill("Initrode");
  await create.getByRole("button", { name: /^(Save|Create)/ }).click();
  await expect(page.getByRole("link", { name: "Initrode", exact: true })).toBeVisible();

  await page.goto("/crm/tasks/calendar");
  const today = utcDay(0);
  const cell = (day: string) => page.locator("td").filter({ has: page.locator(`time[datetime="${day}"]`) });
  const task = (day: string, title: string) => cell(day).getByRole("button", { name: title });
  const choose = async (day: string, title: string, item: string | RegExp) => {
    await expect(page.locator("[role=menu]")).toHaveCount(0); // the last one may still be animating out
    await task(day, title).click();
    await page.getByRole("menuitem", { name: item }).click();
  };

  // Add: the day is filled in, the record is required.
  const newTask = page.getByRole("dialog", { name: "New task" });
  await expect(async () => {
    await cell(today).getByRole("button", { name: /^New task on / }).click();
    await expect(newTask).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await expect(newTask.getByLabel("Due date", { exact: true })).toHaveValue(today);
  await newTask.getByLabel("Title", { exact: true }).fill("Call back");
  const save = newTask.getByRole("button", { name: "Save", exact: true });
  await expect(save).toBeDisabled();
  await newTask.getByRole("combobox", { name: /^Linked to/ }).click();
  await page.getByPlaceholder("Search…").fill("Initro");
  await page.getByRole("option", { name: /Initrode/ }).click();
  await expectNoSeriousA11yViolations(page);
  await save.click();
  await expect(newTask).toBeHidden();
  await expect(task(today, "Call back")).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // Done and back.
  await choose(today, "Call back", "Mark as done");
  await expect(task(today, "Call back")).toContainText("(Done)");
  await choose(today, "Call back", "Reopen");
  await expect(task(today, "Call back")).not.toContainText("(Done)");

  // Edit; closing returns the focus to the task.
  await choose(today, "Call back", "Edit task");
  const edit = page.getByRole("dialog", { name: "Edit task" });
  await page.keyboard.press("Escape");
  await expect(edit).toBeHidden();
  await expect(task(today, "Call back")).toBeFocused();
  await choose(today, "Call back", "Edit task");
  await edit.getByLabel("Title", { exact: true }).fill("Call again");
  await edit.getByRole("button", { name: "Save", exact: true }).click();
  await expect(task(today, "Call again")).toBeVisible();

  // Open the record.
  await choose(today, "Call again", "Open Initrode");
  await expect(page.getByRole("heading", { name: "Initrode", level: 1 })).toBeVisible();

  // Week view and phone offer the same.
  await page.goto("/crm/tasks/calendar?view=week&owner=me");
  await expect(page.getByRole("button", { name: /^New task on / })).toHaveCount(7);
  await expect(page.getByRole("button", { name: "Call again" })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/crm/tasks/calendar");
  await page.getByRole("button", { name: "Call again" }).click();
  await page.getByRole("menuitem", { name: "Archive task" }).click();
  const confirm = page.getByRole("dialog", { name: "Archive task" });
  await confirm.getByRole("button", { name: "Archive task" }).click();
  await expect(page.getByRole("button", { name: "Call again" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await expectNoSeriousA11yViolations(page);

  // The + of the menu and the quick action on Home use the same address; closing removes ?new=1.
  await page.goto("/crm/tasks?new=1");
  await expect(newTask).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/crm\/tasks$/);
});
