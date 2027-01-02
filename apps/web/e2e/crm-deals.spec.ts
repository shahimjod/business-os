import { expect, test, type Locator } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";

const STAGES = ["Lead", "Qualified", "Proposal", "Negotiation", "Won", "Lost"];

test("deals board: the move menu is named, and two quick failed moves leave the card where it was", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await signUpAndLogIn(page, "DealFail");
  await page.goto("/crm/deals?new=1");
  const dialog = page.getByRole("dialog", { name: "New deal" });
  await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("Beta");
  await dialog.getByRole("button", { name: "Create deal", exact: true }).click();
  await expect(page).toHaveURL(/\/crm\/deals\/[0-9a-f-]{36}$/);
  await page.goto("/crm/deals/board");

  // Each server action is held until released; the browser is offline, as with a dropped connection.
  const gates: (() => void)[] = [];
  await page.route(
    (url) => url.pathname === "/crm/deals/board",
    async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const offline = await new Promise<boolean>((resolve) => gates.push(() => resolve(true)));
      await (offline ? route.abort("internetdisconnected") : route.continue());
    },
  );
  const column = (name: string) => page.getByRole("region", { name, exact: true }).getByRole("article");
  const move = async (to: string) => {
    await page.getByRole("button", { name: "Move to… Beta", exact: true }).click();
    await expect(page.getByRole("menu", { name: "Move to… Beta" })).toBeVisible();
    await page.getByRole("menuitem", { name: to, exact: true }).click();
    await expect(column(to)).toHaveCount(1);
  };
  const errors = page.getByRole("button", { name: "Refresh" });
  await page.evaluate(() => void (document.body.dataset.sameDocument = "yes"));
  await page.context().setOffline(true);
  await move("Qualified");
  await move("Proposal");
  await expect.poll(() => gates.length).toBe(1);
  gates[0]!();
  await expect(errors).toHaveCount(1);
  // The second move is still pending: the first failure must not undo it.
  await expect.poll(() => gates.length).toBe(2);
  await expect(column("Proposal")).toHaveCount(1);
  gates[1]!();
  await expect(errors).toHaveCount(2);
  await expect(column("Lead")).toHaveCount(1);
  // A refresh without a connection would have replaced the page with the browser's error page, a moment later.
  await page.waitForTimeout(2000);
  await expect(page.locator("body[data-same-document]")).toHaveCount(1);
  await expect(column("Lead")).toHaveCount(1);

  // A move the server refuses (someone else moved the deal) still reloads the board.
  await page.context().setOffline(false);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  const other = await page.context().newPage();
  await other.goto("/crm/deals/board");
  await other.getByRole("button", { name: "Move to… Beta", exact: true }).click();
  await other.getByRole("menuitem", { name: "Negotiation", exact: true }).click();
  await expect(other.getByText("Beta moved to Negotiation", { exact: true })).toBeAttached();
  await other.close();
  await page.bringToFront();
  await page.getByRole("button", { name: "Move to… Beta", exact: true }).click();
  await page.getByRole("menuitem", { name: "Won", exact: true }).click();
  await expect(column("Negotiation")).toHaveCount(1);
});

test("deals: create, move by drag and by keyboard, won, a11y", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 }); // six 288px columns, so no drop target is off-screen
  await signUpAndLogIn(page, "Deals");
  const column = (name: string) => page.getByRole("region", { name, exact: true });

  // 1. Board: six default stages.
  await page.goto("/crm/deals/board");
  for (const s of STAGES) await expect(page.getByRole("heading", { name: s, level: 2, exact: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // 2. New deal opens the dialog on the board and stays there.
  await page.getByRole("button", { name: "New deal", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New deal" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("Acme renewal");
  await dialog.getByLabel("Amount", { exact: true }).fill("12,500");
  await dialog.getByRole("button", { name: "Create deal", exact: true }).click();
  await expect(column("Lead").getByRole("article").filter({ hasText: "Acme renewal" })).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/crm\/deals\/board$/);
  await page.getByRole("link", { name: "Acme renewal", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Acme renewal", level: 1 })).toBeVisible();
  await expect(page.getByRole("main").getByText("$12,500.00").first()).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // 3. The card sits in Lead; the header shows the count and the total.
  await page.goto("/crm/deals/board");
  const card = page.getByRole("article").filter({ hasText: "Acme renewal" });
  await expect(column("Lead").getByRole("article").filter({ hasText: "Acme renewal" })).toBeVisible();
  await expect(column("Lead")).toContainText("1 deal");
  await expect(column("Lead")).toContainText("$12,500.00");

  // 4. Drag to Qualified.
  // shortcut: native HTML5 DnD under dragTo can be flaky; if it is in CI, mark only this step test.fixme and keep the keyboard step.
  await card.dragTo(column("Qualified"));
  await expect(column("Qualified").getByRole("article").filter({ hasText: "Acme renewal" })).toBeVisible();
  await expect(page.getByText("Acme renewal moved to Qualified", { exact: true })).toBeAttached();

  // 5. Keyboard: Move to menu, arrow to Won, Enter. Persists across reload.
  const trigger = page.getByRole("button", { name: "Move to… Acme renewal", exact: true });
  await trigger.focus();
  await page.keyboard.press("Enter");
  // Radix moves focus in a setTimeout: wait for each item, or a fast second press skips past Won.
  // The menu leaves out the current stage, Qualified.
  for (const s of ["Lead", "Proposal", "Negotiation"]) {
    await expect(page.getByRole("menuitem", { name: s, exact: true })).toBeFocused();
    await page.keyboard.press("ArrowDown");
  }
  await expect(page.getByRole("menuitem", { name: "Won", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(column("Won").getByRole("article").filter({ hasText: "Acme renewal" })).toBeVisible();
  // The card moves before the save finishes; the announcement comes after it, so the reload cannot cancel the save.
  await expect(page.getByText("Acme renewal moved to Won", { exact: true })).toBeAttached();
  await page.reload();
  await expect(column("Won").getByRole("article").filter({ hasText: "Acme renewal" })).toBeVisible();

  // 6. The won deal is in the filtered list.
  await page.goto("/crm/deals?status=won");
  await expect(page.getByRole("table").getByRole("link", { name: "Acme renewal", exact: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // Hydration guard: list and board must render without server/client mismatches.
  // Another locale and zone than the server's, so locale-dependent formatting shows up.
  const other = await page.context().browser()!.newContext({
    baseURL: new URL(page.url()).origin,
    locale: "en-GB",
    timezoneId: "Asia/Kolkata",
    storageState: await page.context().storageState(),
  });
  const guard = await other.newPage();
  const hydration: string[] = [];
  guard.on("pageerror", (e) => hydration.push(e.message));
  guard.on("console", (m) => m.type() === "error" && hydration.push(m.text()));
  await guard.goto("/crm/deals?status=won"); // the only deal is won: a row with date cells must render
  await expect(guard.getByRole("table").getByRole("link", { name: "Acme renewal", exact: true })).toBeVisible();
  await guard.waitForLoadState("networkidle");
  await guard.goto("/crm/deals/board");
  await guard.waitForLoadState("networkidle");
  // The production build reports hydration mismatches as minified React errors.
  expect(hydration.filter((m) => /hydrat|React error #(418|423|425)/i.test(m))).toEqual([]);
  await other.close();

  // 7. Home: no open deals remain.
  await page.goto("/");
  await expect(page.getByText(/^0 deals in /)).toBeVisible();
  await expect(page.getByRole("region", { name: "Open deals by stage" })).toContainText("No open deals");
});

test("deals: a decimal comma and an unfinished close date are refused, not guessed or cleared", async ({ page }) => {
  await signUpAndLogIn(page, "DealInput");
  const commaError = "Use a point for decimals, for example 12.50. A comma or space only separates thousands.";
  await page.goto("/crm/deals?new=1");
  const dialog = page.getByRole("dialog", { name: "New deal" });
  await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("Comma deal");
  await dialog.getByLabel("Amount", { exact: true }).fill("12,50");
  await dialog.getByRole("button", { name: "Create deal", exact: true }).click();
  await expect(dialog.getByText(commaError)).toBeVisible();

  // Only the month is typed: the browser reports the value as "".
  await dialog.getByLabel("Amount", { exact: true }).fill("1,250.50");
  const close = dialog.getByLabel("Expected close date");
  await close.focus();
  await page.keyboard.type("03");
  await dialog.getByRole("button", { name: "Create deal", exact: true }).click();
  await expect(dialog.getByText("Check this value.")).toBeVisible();
  await expect(dialog).toBeVisible();

  await close.fill("2027-03-01");
  await dialog.getByRole("button", { name: "Create deal", exact: true }).click();
  await expect(page).toHaveURL(/\/crm\/deals\/[0-9a-f-]{36}$/);
  const main = page.getByRole("main");
  await expect(main.getByText("$1,250.50").first()).toBeVisible();

  // Half-deleting the stored date and saving keeps it.
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Expected close date").filter({ visible: true }).focus();
  await page.keyboard.press("Delete");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(main.getByText("Check this value.")).toBeVisible();
  await page.reload();
  await expect(main.getByText("Mar 1, 2027").first()).toBeVisible();

  // Clearing the whole date on purpose removes it.
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Expected close date").filter({ visible: true }).fill("");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
  await page.reload();
  await expect(main.getByText("Mar 1, 2027")).toHaveCount(0);

  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill("12,50");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(main.getByText(commaError)).toBeVisible();
});

test("deal custom fields: define, create, edit, timeline label, filter list and board, a11y", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await signUpAndLogIn(page, "DealFields");

  await page.goto("/settings/custom-fields");
  await page.getByRole("tab", { name: "Deals" }).click();
  await page.getByRole("button", { name: "New field" }).click();
  const field = page.getByRole("dialog", { name: "New field" });
  await field.getByLabel("Label").fill("Tier");
  await field.getByRole("combobox", { name: "Type" }).click();
  await page.getByRole("option", { name: "Select", exact: true }).click();
  await field.getByLabel("Option 1", { exact: true }).fill("Gold");
  await field.getByRole("button", { name: "Add option" }).click();
  await field.getByLabel("Option 2", { exact: true }).fill("Silver");
  await field.getByLabel("Required").check();
  await field.getByRole("button", { name: "Save" }).click();
  await expect(field).toBeHidden();
  await expect(page.getByRole("cell", { name: "Tier", exact: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  const pick = async (scope: Locator, option: string) => {
    await scope.getByRole("combobox", { name: "Tier" }).click();
    await page.getByRole("option", { name: option, exact: true }).click();
  };

  // The dialog shows the required field and refuses a deal without it.
  await page.goto("/crm/deals?new=1");
  const dialog = page.getByRole("dialog", { name: "New deal" });
  await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("Gold deal");
  await dialog.getByRole("button", { name: "Create deal", exact: true }).click();
  await expect(dialog.getByText("This field is required.")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await pick(dialog, "Gold");
  await dialog.getByRole("button", { name: "Create deal", exact: true }).click();
  await expect(page).toHaveURL(/\/crm\/deals\/[0-9a-f-]{36}$/);
  const main = page.getByRole("main");
  const tier = main.locator("dl > div").filter({ has: page.getByRole("term").filter({ hasText: "Tier" }) }).locator("dd");
  await expect(tier).toHaveText("Gold");

  // Edit: only the custom field changes, and the timeline names it.
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await pick(main, "Silver");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(tier).toHaveText("Silver");
  await expect(page.getByText("Changed: Tier").first()).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // List filter.
  await page.goto("/crm/deals");
  const panel = page.getByRole("complementary", { name: "Filters" });
  const link = page.getByRole("table").getByRole("link", { name: "Gold deal", exact: true });
  await pick(panel, "Gold");
  await expect(page).toHaveURL(/cf=tier%3Agold/);
  await expect(link).toHaveCount(0);
  await pick(panel, "Silver");
  await expect(link).toBeVisible();
  await panel.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/crm\/deals$/);
  await expectNoSeriousA11yViolations(page);

  // Board filter: cards, counts, and the move still works.
  await page.goto("/crm/deals/board");
  const filters = page.getByRole("group", { name: "Filters" });
  const lead = page.getByRole("region", { name: "Lead", exact: true });
  await pick(filters, "Gold");
  await expect(page).toHaveURL(/cf=tier%3Agold/);
  await expect(lead.getByRole("article")).toHaveCount(0);
  await expect(lead).toContainText("0 deals");
  await pick(filters, "Silver");
  await expect(lead.getByRole("article")).toHaveCount(1);
  await expect(lead).toContainText("1 deal");
  await expectNoSeriousA11yViolations(page);
  await page.getByRole("button", { name: "Move to… Gold deal", exact: true }).click();
  await page.getByRole("menuitem", { name: "Qualified", exact: true }).click();
  await expect(page.getByText("Gold deal moved to Qualified", { exact: true })).toBeAttached();
  const qualified = page.getByRole("region", { name: "Qualified", exact: true });
  await expect(qualified).toContainText("1 deal");
  await expect(lead).toContainText("0 deals");
  await expect(page).toHaveURL(/cf=tier%3Asilver/);

  // New deal, cancelled or created, leaves the user on the filtered board.
  const newDeal = page.getByRole("button", { name: "New deal", exact: true });
  await newDeal.click();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await expect(newDeal).toBeFocused();
  await newDeal.click();
  await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("Silver deal");
  await pick(dialog, "Silver");
  await dialog.getByRole("button", { name: "Create deal", exact: true }).click();
  await expect(lead.getByRole("article").filter({ hasText: "Silver deal" })).toBeVisible();
  await expect(page).toHaveURL(/\/crm\/deals\/board\?.*cf=tier%3Asilver/);
  await filters.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/crm\/deals\/board\?pipeline=[0-9a-f-]+$|\/crm\/deals\/board$/);
});

test("board: a pipeline switch and a filter change made close together keep both", async ({ page }) => {
  await signUpAndLogIn(page, "BoardQuick");
  await page.goto("/settings/pipelines");
  await page.getByRole("button", { name: "New pipeline" }).click();
  const create = page.getByRole("dialog", { name: "New pipeline" });
  await create.getByLabel("Pipeline name").fill("Renewals");
  await create.getByRole("button", { name: "Save" }).click();
  await expect(create).toBeHidden();

  await page.goto("/settings/custom-fields");
  await page.getByRole("tab", { name: "Deals" }).click();
  await page.getByRole("button", { name: "New field" }).click();
  const field = page.getByRole("dialog", { name: "New field" });
  await field.getByLabel("Label").fill("VIP");
  await field.getByRole("combobox", { name: "Type" }).click();
  await page.getByRole("option", { name: "Yes / No", exact: true }).click();
  await field.getByRole("button", { name: "Save" }).click();
  await expect(field).toBeHidden();

  const choose = async (combobox: string, option: string) => {
    await page.getByRole("combobox", { name: combobox }).click();
    await page.getByRole("option", { name: option, exact: true }).click();
  };
  const changes = [() => choose("VIP", "Yes"), () => choose("Pipeline", "Renewals")];
  for (const order of [changes, [...changes].reverse()]) {
    await page.goto("/crm/deals/board");
    await expect(page.getByRole("combobox", { name: "Pipeline" })).toHaveText("Sales");
    // Neither change has been answered when the second one is made.
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/crm\/deals\/board\?/, async (route) => {
      await held;
      await route.continue().catch(() => {}); // the router may have dropped the first request
    });
    for (const change of order) await change();
    release();
    await expect(page).toHaveURL(/(?=.*pipeline=)(?=.*cf=vip%3Atrue)/);
    await expect(page.getByRole("combobox", { name: "Pipeline" })).toHaveText("Renewals");
    await expect(page.getByRole("combobox", { name: "VIP" })).toHaveText("Yes");
    await page.unrouteAll({ behavior: "wait" });
  }
});

test("deals list: a typed search is applied when a filter changes at once", async ({ page }) => {
  await signUpAndLogIn(page, "DealSearch");
  for (const name of ["Alpha", "Beta"]) {
    await page.goto("/crm/deals?new=1");
    const dialog = page.getByRole("dialog", { name: "New deal" });
    await dialog.getByRole("textbox", { name: "Name", exact: true }).fill(name);
    await dialog.getByRole("button", { name: "Create deal", exact: true }).click();
    await expect(page).toHaveURL(/\/crm\/deals\/[0-9a-f-]{36}$/);
  }
  await page.goto("/crm/deals");
  const table = page.getByRole("table");
  await expect(table.getByRole("link", { name: "Beta", exact: true })).toBeVisible();
  // No Enter and no pause: the filter click follows the typing.
  await page.getByRole("searchbox", { name: "Search deals" }).fill("Alp");
  await page.getByRole("complementary", { name: "Filters" }).getByRole("checkbox", { name: "Show archived" }).click();
  await expect(page).toHaveURL(/(?=.*q=Alp)(?=.*archived=true)/);
  await expect(table.getByRole("link", { name: "Alpha", exact: true })).toBeVisible();
  await expect(table.getByRole("link", { name: "Beta", exact: true })).toHaveCount(0);
  // Clear filters keeps the search.
  await page.getByRole("complementary", { name: "Filters" }).getByRole("button", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/crm\/deals\?q=Alp$/);
});

test("deal: create the person and company while typing, then columns and export on the list", async ({ page }) => {
  await signUpAndLogIn(page, "DealLinks");
  await page.goto("/crm/deals?new=1");
  const dialog = page.getByRole("dialog", { name: "New deal" });
  await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("Linked deal");
  await dialog.getByLabel("Expected close date").fill("2020-01-15");
  await expect(dialog.getByText("Past due: this date has passed.")).toBeVisible();
  for (const [field, name] of [["Company", "Globex"], ["Person", "Ann Lee"]] as const) {
    await dialog.getByRole("combobox", { name: field }).click();
    await page.getByPlaceholder("Search…").fill(name);
    const create = page.getByRole("option", { name: `Create ${field.toLowerCase()} "${name}"`, exact: true });
    await expect(create).toBeVisible();
    // Enter on typed text creates nothing: the entry must be reached first.
    await page.keyboard.press("Enter");
    await expect(create).toBeVisible();
    if (field === "Company") await create.click();
    else {
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
    }
    await expect(dialog.getByRole("combobox", { name: `${field}: ${name}` })).toBeVisible();
  }
  await dialog.getByRole("button", { name: "Create deal", exact: true }).click();
  await expect(page).toHaveURL(/\/crm\/deals\/[0-9a-f-]{36}$/);
  const main = page.getByRole("main");
  await expect(main.getByRole("link", { name: "Globex", exact: true })).toHaveCount(1);
  await expect(main.getByRole("link", { name: "Ann Lee", exact: true })).toHaveCount(1);
  await expect(main.getByText("Past due", { exact: true })).toBeVisible();

  await page.goto("/crm/deals");
  const table = page.getByRole("table");
  await expect(table.getByRole("link", { name: "Ann Lee", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Columns", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: "Person", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(table.getByRole("columnheader", { name: "Person" })).toHaveCount(0);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export", exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/^deals-.*\.csv$/);
  await expectNoSeriousA11yViolations(page);
});
