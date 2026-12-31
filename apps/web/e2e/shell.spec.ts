import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { fillSignup, signUpAndLogIn, uniqueStamp, verifyAndLogIn } from "./helpers/auth";
import { latestEmailTo } from "./helpers/mailpit";
import { openPalette } from "./helpers/palette";

test("sidebar: groups, active row, nested settings pages, keyboard navigation", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signUpAndLogIn(page, "Shell");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav).toBeVisible();
  expect((await nav.boundingBox())!.width).toBe(232);

  const home = nav.getByRole("link", { name: "Home", exact: true });
  const settings = nav.getByRole("link", { name: "Settings", exact: true });
  await expect(home).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("list", { name: "Organization" })).toContainText("Settings");
  // Sub-pages only appear inside Settings.
  await expect(nav.getByRole("link", { name: "Members", exact: true })).toHaveCount(0);

  // Keyboard: skip link first, then the sidebar rows in order.
  await page.goto("/");
  await expect(home).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(home).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(nav.getByRole("link", { name: "Directory", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(nav.locator('a[href="/crm"]')).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(nav.getByRole("link", { name: "Deals", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(nav.getByRole("link", { name: "Tasks", exact: true })).toBeFocused();
  for (const name of ["Books", "Accounts", "Journal"]) {
    await page.keyboard.press("Tab");
    await expect(nav.getByRole("link", { name, exact: true })).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(settings).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/settings\/organization$/);

  await expect(home).not.toHaveAttribute("aria-current", "page");
  await expect(settings).not.toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Organization", exact: true })).toHaveAttribute("aria-current", "page");
  for (const name of ["Members", "Teams", "Currencies", "Tax rates"]) {
    await expect(nav.getByRole("link", { name, exact: true })).toBeVisible();
  }
  await nav.getByRole("link", { name: "Teams", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/teams$/);
  await expect(nav.getByRole("link", { name: "Teams", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Organization", exact: true })).not.toHaveAttribute("aria-current", "page");
  await expectNoSeriousA11yViolations(page);

  // Below 1024px the sidebar moves into the drawer.
  await page.setViewportSize({ width: 1023, height: 800 });
  await expect(nav).toBeHidden();
  await expect(page.getByRole("button", { name: "Open navigation" })).toBeVisible();
});

test("Home: title, trial line, setup progress; axe in light and dark", async ({ page }) => {
  const user = await signUpAndLogIn(page, "ShellHome");
  await expect(page.getByRole("heading", { name: "Home", level: 1 })).toBeVisible();
  await expect(page.getByText(/^Trial ends .+, 14 days left$/)).toBeVisible();
  const figures = page.getByRole("group", { name: "Key figures" });
  for (const [label, n] of [["Companies", "0"], ["People", "0"], ["Members", "1"]]) {
    const cell = figures.locator("dl > div").filter({ has: page.getByRole("term").filter({ hasText: label }) });
    await expect(cell.locator("dd").first()).toHaveText(n);
    if (label === "Companies") await expect(cell).toContainText("Same as last week");
  }
  const progress = page.getByRole("progressbar", { name: "Setup progress" });
  await expect(progress).toHaveAttribute("aria-valuemin", "0");
  await expect(progress).toHaveAttribute("aria-valuemax", "3");
  await expect(progress).toHaveAttribute("aria-valuenow", "0");
  await expect(page.getByRole("region", { name: "Set up Orbit" })).toContainText("0 of 3");
  // The owner's own signup is the first activity row, with initials.
  const activity = page.getByRole("region", { name: "Recent activity" });
  await expect(activity.getByRole("listitem").first()).toContainText(user.name.split(" ").map((w) => w[0]).join("")); // "ShellHome User" gives "SU"
  await expectNoSeriousA11yViolations(page);

  await page.evaluate(() => localStorage.setItem("orbit-theme", "dark"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("heading", { name: "Home", level: 1 })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  test("drawer holds the same sidebar and closes on navigation", async ({ page }) => {
    await signUpAndLogIn(page, "ShellMobile");
    await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
    await page.getByRole("button", { name: "Open navigation" }).click();
    const drawer = page.getByRole("dialog", { name: "Navigation" });
    const nav = drawer.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
    await expectNoSeriousA11yViolations(page);
    await nav.getByRole("link", { name: "Settings", exact: true }).click();
    await expect(page).toHaveURL(/\/settings\/organization$/);
    await expect(drawer).toBeHidden();
    await page.getByRole("button", { name: "Open navigation" }).click();
    await expect(drawer.getByRole("link", { name: "Organization", exact: true })).toHaveAttribute("aria-current", "page");
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
  });
});
test("375px: a long organization name leaves the top bar inside the screen, light and dark", async ({ page }) => {
  const stamp = uniqueStamp();
  const email = `e2e-longorg-${stamp}@example.com`;
  await page.goto("/signup");
  await fillSignup(page, { name: "Long Org", email, orgName: `Northwind Traders and Sons International Holdings ${stamp}` });
  await verifyAndLogIn(page, email);
  await expect(page.getByRole("heading", { name: "Home", level: 1 })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(async () => {
    await page.getByRole("button", { name: /^Organization: / }).click();
    await expect(page.getByRole("menu")).toBeVisible({ timeout: 1_000 });
  }).toPass();
  const menu = (await page.getByRole("menu").boundingBox())!;
  expect(menu.x).toBeGreaterThanOrEqual(0);
  expect(menu.x + menu.width).toBeLessThanOrEqual(375);
  await page.keyboard.press("Escape");
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => localStorage.setItem("orbit-theme", t), theme);
    for (const [path, heading] of [["/", "Home"], ["/directory/companies", "Companies"], ["/crm/deals/board", "Deals"]] as const) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      for (const button of await page.locator("header").first().getByRole("button").all()) {
        const box = (await button.boundingBox())!;
        expect(box.x + box.width, `${path} ${theme}`).toBeLessThanOrEqual(375);
      }
      expect(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.querySelector("header")!.scrollWidth)), `${path} ${theme}`).toBeLessThanOrEqual(375);
    }
  }
});

test("palette: Go to pages and New deal; Back and reload do not reopen the dialog", async ({ page }) => {
  await signUpAndLogIn(page, "ShellPalette");
  await openPalette(page, "Go to Tasks");
  await page.getByRole("option", { name: "Go to Tasks" }).click();
  await expect(page).toHaveURL(/\/crm\/tasks$/);

  const dialog = page.getByRole("dialog", { name: "New deal" });
  await openPalette(page, "New deal");
  await page.getByRole("option", { name: "New deal", exact: true }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/crm\/deals$/);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Deals", level: 1 }).last()).toBeVisible();
  await expect(dialog).toBeHidden();

  // Back closes the dialog when the user was already on the list.
  await openPalette(page, "New deal");
  await page.getByRole("option", { name: "New deal", exact: true }).click();
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/crm\/deals$/);
  await expect(dialog).toBeHidden();

  // Saving leaves no ?new=1 behind in history either.
  await openPalette(page, "New deal");
  await page.getByRole("option", { name: "New deal", exact: true }).click();
  await dialog.getByLabel("Name").fill("Palette deal");
  await dialog.getByRole("button", { name: "Create deal" }).click();
  await expect(page).toHaveURL(/\/crm\/deals\/[0-9a-f-]{36}$/);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Deals", level: 1 }).last()).toBeVisible();
  await expect(dialog).toBeHidden();
});

test("a page without permission says so in words", async ({ page, browser }) => {
  await signUpAndLogIn(page, "ShellForbidden");
  const email = `e2e-forbidden-${uniqueStamp()}@example.com`;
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
  await viewer.getByRole("button", { name: "Accept invitation" }).click();
  await expect(viewer).toHaveURL(/\/$/);
  await page.goto("/settings/members");
  await page.getByRole("combobox", { name: "Role for Vera Viewer" }).click();
  await page.getByRole("option", { name: "Viewer" }).click();
  await expect(page.getByRole("combobox", { name: "Role for Vera Viewer" })).toContainText("Viewer");
  // The picker shows the new role before the save has committed, so load the page until the role is in force.
  await expect(async () => {
    await viewer.goto("/directory/import/companies");
    await expect(viewer.getByRole("heading", { name: "You do not have access to this page" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await context.close();
});

/** A new organization with a second Lost stage, "Ghosted", and one deal, "Acme renewal". Returns the deal page's URL. */
async function dealWithTwoLostStages(page: Page): Promise<string> {
  await page.setViewportSize({ width: 1900, height: 900 }); // seven 288px columns
  await signUpAndLogIn(page, "ShellLost");
  await page.goto("/settings/pipelines");
  await page.getByRole("button", { name: "Add stage to Sales" }).click();
  const stage = page.getByRole("dialog", { name: "Add stage to Sales" });
  await stage.getByLabel("Stage name").fill("Ghosted");
  await stage.getByLabel("Win probability (%)").fill("0");
  await stage.getByLabel("Type").click();
  await page.getByRole("option", { name: "Lost", exact: true }).click();
  await stage.getByRole("button", { name: "Save" }).click();
  await expect(stage).toBeHidden();

  await page.goto("/crm/deals?new=1");
  const create = page.getByRole("dialog", { name: "New deal" });
  await create.getByLabel("Name", { exact: true }).fill("Acme renewal");
  await create.getByRole("button", { name: "Create deal" }).click();
  await expect(page).toHaveURL(/\/crm\/deals\/[0-9a-f-]{36}$/);

  return page.url();
}

async function moveTo(page: Page, stage: string) {
  await page.getByRole("button", { name: "Move to… Acme renewal", exact: true }).click();
  await page.getByRole("menuitem", { name: stage, exact: true }).click();
}

const moved = (page: Page, stage: string) => expect(page.getByText(`Acme renewal moved to ${stage}`, { exact: true })).toBeAttached();

test("a lost deal moved to another Lost stage shows the saved reason", async ({ page }) => {
  await dealWithTwoLostStages(page);
  await page.goto("/crm/deals/board");
  const prompt = page.getByRole("dialog");
  const reason = prompt.getByLabel("Lost reason");
  for (const [to, saved] of [["Lost", ""], ["Ghosted", "Budget"]] as const) {
    await moveTo(page, to);
    await expect(reason).toHaveValue(saved);
    if (!saved) await reason.fill("Budget");
    await prompt.getByRole("button", { name: "Mark lost" }).click();
    await moved(page, to);
  }
});

test("erasing the shown lost reason clears it", async ({ page }) => {
  const deal = await dealWithTwoLostStages(page);
  await page.goto("/crm/deals/board");
  const prompt = page.getByRole("dialog");
  const reason = prompt.getByLabel("Lost reason");
  for (const [to, typed] of [["Lost", "Budget"], ["Ghosted", ""]] as const) {
    await moveTo(page, to);
    await reason.fill(typed);
    await prompt.getByRole("button", { name: "Mark lost" }).click();
    await moved(page, to);
  }
  await page.goto(deal);
  await expect(page.getByRole("heading", { name: "Acme renewal", level: 1 })).toBeVisible();
  await expect(page.getByText("Lost reason", { exact: true })).toHaveCount(0);
});

test("a second move before the board has reloaded shows the reason just given", async ({ page }) => {
  await dealWithTwoLostStages(page);
  await page.goto("/crm/deals/board");
  const prompt = page.getByRole("dialog");
  const reason = prompt.getByLabel("Lost reason");
  await moveTo(page, "Lost");
  await reason.fill("Budget");
  await prompt.getByRole("button", { name: "Mark lost" }).click();
  await moved(page, "Lost");
  await page.waitForLoadState("networkidle");
  // From here on the board cannot reload: its requests are never answered.
  await page.route(/\/crm\/deals\/board/, (route) => (route.request().method() === "GET" ? undefined : route.continue()));
  await moveTo(page, "Ghosted");
  await reason.fill("Timing");
  await prompt.getByRole("button", { name: "Mark lost" }).click();
  await moved(page, "Ghosted");
  await moveTo(page, "Lost");
  await expect(reason).toHaveValue("Timing");
});

test("palette: New company and New person open their create dialogs", async ({ page }) => {
  await signUpAndLogIn(page, "ShellCreate");
  for (const [command, url, dialog] of [
    ["New company", /\/directory\/companies\?new=1/, "New company"],
    ["New person", /\/directory\/people\?new=1/, "New person"],
  ] as const) {
    await page.goto("/");
    await openPalette(page, command);
    await page.getByRole("option", { name: command, exact: true }).click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole("dialog", { name: dialog })).toBeVisible();
  }
});
