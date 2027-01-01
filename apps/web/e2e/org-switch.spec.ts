import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";
import { latestEmailTo } from "./helpers/mailpit";
import { goTo } from "./helpers/nav";
import { openPalette } from "./helpers/palette";

const header = (page: Page, org: string) => page.getByRole("button", { name: `Organization: ${org}` });
const companies = (page: Page) => page.getByRole("heading", { name: "Companies", level: 1 });
const staleDialog = (page: Page) => page.getByRole("alertdialog", { name: "The active organization changed" });

async function fillNewCompany(page: Page, name: string) {
  await page.getByRole("button", { name: "New company" }).click();
  const dialog = page.getByRole("dialog", { name: "New company" });
  await dialog.getByLabel("Name").fill(name);
  return dialog;
}

/** On the companies list. */
async function createCompany(page: Page, name: string) {
  const dialog = await fillNewCompany(page, name);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("link", { name })).toBeVisible();
}

const orgName = (page: Page) => page.getByLabel("Organization name");

async function switchTo(page: Page, from: string, to: string) {
  await header(page, from).click();
  await page.getByRole("menuitemradio", { name: to }).click();
}

/** `page` owns one organization and holds an invitation link to a second one. */
async function invitedToSecondOrg(page: Page) {
  const own = await signUpAndLogIn(page, "SwitchOwn");
  const hostContext = await page.context().browser()!.newContext();
  const host = await hostContext.newPage();
  const { orgName: second } = await signUpAndLogIn(host, "SwitchHost");
  await host.goto("/settings/members?invite=1");
  const dialog = host.getByRole("dialog", { name: "Invite member" });
  await dialog.getByLabel("Email").fill(own.email);
  await dialog.getByRole("button", { name: "Send invitation" }).click();
  await expect(dialog).toBeHidden();
  const invite = (await latestEmailTo(own.email)).links.find((l) => /\/invite\/[A-Za-z0-9_-]+$/.test(l))!;
  return { user: own.name, own: own.orgName, second, invite, host };
}

async function accept(page: Page, invite: string) {
  await page.goto(invite);
  await page.getByRole("button", { name: "Accept invitation" }).click();
  await expect(page.getByRole("heading", { name: "Home", level: 1 })).toBeVisible();
}

test("the same tab shows the new organization on every page after a switch, also after Back", async ({ page }) => {
  const { own, second, invite } = await invitedToSecondOrg(page);
  await accept(page, invite);
  await expect(header(page, second)).toBeVisible();

  // From Home to Home, there and back.
  await switchTo(page, second, own);
  await expect(header(page, own)).toBeVisible();
  await switchTo(page, own, second);
  await expect(header(page, second)).toBeVisible();

  // Fill the client router cache with pages of the second organization.
  await goTo(page, "Sales", "Companies");
  await expect(companies(page)).toBeVisible();
  const dialog = await fillNewCompany(page, "Second Org Ltd");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("link", { name: "Second Org Ltd" })).toBeVisible();
  await companies(page).evaluate((h) => h.setAttribute("data-visited", "second"));

  await switchTo(page, second, own);
  await expect(page).toHaveURL(/\/$/);
  await expect(header(page, own)).toBeVisible();
  await page.goBack();
  await expect(companies(page)).toBeVisible();
  await expect(page.getByText("No companies yet")).toBeVisible();
  await expect(header(page, own)).toBeVisible();
  await expect(page.getByRole("link", { name: "Second Org Ltd" })).toHaveCount(0);
  await expect(page.locator("[data-visited]")).toHaveCount(0); // rebuilt, so no form or list state of the other organization

  // The command palette switches the same way.
  await openPalette(page, "Switch organization");
  await page.getByRole("option", { name: `Switch organization: ${second}` }).click();
  await expect(header(page, second)).toBeVisible();
  await goTo(page, "Sales", "Companies");
  await expect(page.getByRole("link", { name: "Second Org Ltd" })).toBeVisible();
});

test("joining through an invitation while signed in shows the joined organization, also after Back", async ({ page }) => {
  const { second, invite } = await invitedToSecondOrg(page);
  await goTo(page, "Sales", "Companies");
  await expect(companies(page)).toBeVisible();
  await accept(page, invite);
  await expect(header(page, second)).toBeVisible();
  await page.goBack(); // the invitation
  await page.goBack(); // Companies, last seen in the first organization
  await expect(companies(page)).toBeVisible();
  await expect(header(page, second)).toBeVisible();
});

async function remove(host: Page, user: string) {
  await host.goto("/settings/members");
  await host.getByRole("button", { name: `Remove ${user}` }).click();
  const removal = host.getByRole("dialog", { name: `Remove ${user}?` });
  await removal.getByRole("button", { name: "Remove" }).click();
  await expect(removal).toBeHidden();
  await expect(host.getByRole("button", { name: `Remove ${user}` })).toHaveCount(0);
}

/** A tab that cannot hear of a switch in another tab until `hear`, so only the server can stop it. */
async function deafTab(context: BrowserContext) {
  const tab = await context.newPage();
  await tab.addInitScript(() => {
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      return key === "orbit-active-org" && !("hears" in window) ? null : read.call(this, key);
    };
  });
  return { tab, hear: () => tab.evaluate(() => void Object.assign(window, { hears: true })) };
}

const nothingSaved = (page: Page) => page.getByText("Nothing was saved: another organization is active now.").first();

/** Holds the page's next server action on Home. Returns how to let it go on or fail. */
async function holdSwitch(page: Page) {
  let decide: (outcome: "continue" | "abort") => void = () => {};
  const outcome = new Promise<"continue" | "abort">((resolve) => (decide = resolve));
  let used = false;
  await page.route("/", async (route) => {
    if (used || route.request().method() !== "POST") return route.continue();
    used = true;
    return (await outcome) === "abort" ? route.abort() : route.continue();
  });
  return decide;
}

test("another tab cannot save into an organization it does not show, and keeps what was typed", async ({ page, context }) => {
  const { own, second, invite } = await invitedToSecondOrg(page);
  const other = await context.newPage();
  await other.goto("/directory/companies");
  await expect(header(other, own)).toBeVisible();
  const form = await fillNewCompany(other, "Typed Before Switch Ltd");

  // Joining switches this tab; the other one still shows the first organization and may not be used.
  await accept(page, invite);
  await expect(header(page, second)).toBeVisible();
  await expect(staleDialog(other)).toBeVisible();
  await expectNoSeriousA11yViolations(other);
  await other.keyboard.press("Escape");
  await other.keyboard.press("Control+K");
  await other.waitForTimeout(1_000); // time for a palette to open
  await expect(other.getByRole("combobox", { name: "Search commands and records", includeHidden: true })).toHaveCount(0);
  await expect(staleDialog(other)).toBeVisible();
  const save = other.getByRole("dialog", { name: "New company", includeHidden: true }).getByRole("button", { name: "Save", includeHidden: true });
  await expect(save.click({ timeout: 2_000 })).rejects.toThrow(/intercepts pointer events/);

  // A switch back that is still running, or fails, does not release it.
  const failBack = await holdSwitch(page);
  await switchTo(page, second, own);
  await other.waitForTimeout(1_000); // time for a wrong release
  await expect(staleDialog(other)).toBeVisible();
  failBack("abort");
  await expect(header(page, second)).toBeEnabled();
  await expect(staleDialog(other)).toBeVisible();

  // Switching back releases it with its input.
  await switchTo(page, second, own);
  await expect(header(page, own)).toBeVisible();
  await expect(staleDialog(other)).toBeHidden();

  // Any switch blocks it before the server answers; a failed one releases it again.
  const failAway = await holdSwitch(page);
  await switchTo(page, own, second);
  await expect(staleDialog(other)).toBeVisible();
  failAway("abort");
  await expect(staleDialog(other)).toBeHidden();

  // The record lands in the organization the tab shows.
  await expect(form.getByLabel("Name")).toHaveValue("Typed Before Switch Ltd");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  await expect(other.getByRole("link", { name: "Typed Before Switch Ltd" })).toBeVisible();

  // Reloading continues in the new organization.
  await switchTo(page, own, second);
  await expect(header(page, second)).toBeVisible();
  await staleDialog(other).getByRole("button", { name: "Reload page" }).click();
  await expect(header(other, second)).toBeVisible();
  await expect(staleDialog(other)).toBeHidden();
  await expect(other.getByRole("link", { name: "Typed Before Switch Ltd" })).toHaveCount(0);

  // A tab that missed the message (frozen, or restored by the browser) checks again when it is shown.
  for (const event of ["visibilitychange", "pageshow"]) {
    await expect(async () => {
      await other.evaluate((name) => {
        localStorage.setItem("orbit-active-org", "another"); // no storage event in the writing document
        (name === "pageshow" ? window : document).dispatchEvent(new Event(name));
      }, event);
      await expect(staleDialog(other)).toBeVisible({ timeout: 1_000 });
    }).toPass(); // retried until the reloaded shell listens
    await staleDialog(other).getByRole("button", { name: "Reload page" }).click();
    await expect(staleDialog(other)).toBeHidden();
  }
});

test("a page that was still loading during the switch corrects itself", async ({ page, context }) => {
  const { own, second, invite } = await invitedToSecondOrg(page);
  await accept(page, invite);
  const late = await context.newPage();
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let rendered = () => {};
  const renderedForSecond = new Promise<void>((resolve) => (rendered = resolve));
  await late.route("/directory/companies", async (route) => {
    const response = await route.fetch();
    rendered();
    await held;
    await route.fulfill({ response });
  }, { times: 1 });
  const loading = late.goto("/directory/companies");
  await renderedForSecond;
  await switchTo(page, second, own);
  await expect(header(page, own)).toBeVisible();
  release();
  await loading;
  await expect(header(late, own)).toBeVisible();
  await expect(staleDialog(late)).toBeHidden();
  await expect(staleDialog(page)).toBeHidden();
});

test("a settings form that was still loading during the switch holds the values of the organization in the header", async ({ page, context }) => {
  const { own, second, invite } = await invitedToSecondOrg(page);
  await accept(page, invite);
  const late = await context.newPage();
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let rendered = () => {};
  const renderedForSecond = new Promise<void>((resolve) => (rendered = resolve));
  await late.route("/settings/organization", async (route) => {
    const response = await route.fetch();
    rendered();
    await held;
    await route.fulfill({ response });
  }, { times: 1 });
  const loading = late.goto("/settings/organization");
  await renderedForSecond;
  await switchTo(page, second, own);
  await expect(header(page, own)).toBeVisible();
  release();
  await loading;
  await expect(header(late, own)).toBeVisible();
  await expect(orgName(late)).toBeEditable(); // the user owns this organization and is only a member of the other
  await expect(orgName(late)).toHaveValue(own);
});

test("a settings form left open does not come back with its values after a switch from the command palette", async ({ page }) => {
  const { own, second, invite } = await invitedToSecondOrg(page);
  await accept(page, invite);
  await goTo(page, "Settings", "Organization");
  await expect(orgName(page)).toHaveValue(second);
  await openPalette(page, "Switch organization");
  await page.getByRole("option", { name: `Switch organization: ${own}` }).click();
  await expect(header(page, own)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Home", level: 1 })).toBeVisible();
  await goTo(page, "Settings", "Organization");
  await expect(orgName(page)).toBeEditable();
  await expect(orgName(page)).toHaveValue(own);
});

test("another person signing in blocks a tab that shows the previous person's organization", async ({ page, context }) => {
  await signUpAndLogIn(page, "SwitchFirst");
  const other = await context.newPage();
  await other.goto("/directory/companies");
  await expect(companies(other)).toBeVisible();
  await page.getByRole("button", { name: /^Account: / }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  const { orgName } = await signUpAndLogIn(page, "SwitchNext");
  await expect(staleDialog(other)).toBeVisible();
  await staleDialog(other).getByRole("button", { name: "Reload page" }).click();
  await expect(header(other, orgName)).toBeVisible();
});

test("a member removed while a form is open does not save into another organization", async ({ page }) => {
  const { user, own, second, invite, host } = await invitedToSecondOrg(page);
  await host.goto("/directory/companies");
  const existing = await fillNewCompany(host, "Host Company Ltd");
  await existing.getByRole("button", { name: "Save" }).click();
  await expect(existing).toBeHidden();
  await accept(page, invite);
  await goTo(page, "Sales", "Companies");
  await expect(header(page, second)).toBeVisible();
  await expect(page.getByRole("link", { name: "Host Company Ltd" })).toBeVisible();
  const form = await fillNewCompany(page, "Removed Member Ltd");

  await remove(host, user);

  await form.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(header(page, own)).toBeVisible();
  await page.goBack(); // Directory, last seen in the organization the user no longer belongs to
  await expect(companies(page)).toBeVisible();
  await expect(header(page, own)).toBeVisible();
  await expect(page.getByText("No companies yet")).toBeVisible();
  await expect(page.getByRole("link", { name: "Host Company Ltd" })).toHaveCount(0);
  await host.goto("/directory/companies");
  await expect(host.getByRole("table", { name: "Companies" }).getByRole("link")).toHaveText(["Host Company Ltd"]);
});

test("the server refuses a tab that did not hear of the switch: nothing is saved or exported", async ({ page, context }) => {
  const { own, second, invite } = await invitedToSecondOrg(page);
  const { tab, hear } = await deafTab(context);
  await tab.goto("/directory/companies");
  await expect(header(tab, own)).toBeVisible();
  const form = await fillNewCompany(tab, "Typed Before Switch Ltd");
  await accept(page, invite);
  await expect(header(page, second)).toBeVisible();
  await expect(staleDialog(tab)).toBeHidden();

  await form.getByRole("button", { name: "Save" }).click();
  await expect(nothingSaved(tab)).toBeVisible();
  await expect(staleDialog(tab)).toBeVisible();
  await goTo(page, "Sales", "Companies");
  await expect(page.getByText("No companies yet")).toBeVisible();

  // Switching back in the other tab releases it with its input; the first organization is still empty too.
  await hear();
  await switchTo(page, second, own);
  await expect(header(page, own)).toBeVisible();
  await expect(staleDialog(tab)).toBeHidden();
  await goTo(page, "Sales", "Companies");
  await expect(page.getByText("No companies yet")).toBeVisible();
  await expect(form.getByLabel("Name")).toHaveValue("Typed Before Switch Ltd");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  await expect(tab.getByRole("link", { name: "Typed Before Switch Ltd" })).toBeVisible();

  // The export of the old page is refused, and reloading continues in the active organization.
  await tab.reload(); // deaf again
  await expect(header(tab, own)).toBeVisible();
  await switchTo(page, own, second);
  await expect(header(page, second)).toBeVisible();
  const downloads: string[] = [];
  tab.on("download", (d) => downloads.push(d.suggestedFilename()));
  await tab.getByRole("link", { name: "Export" }).click();
  await expect(staleDialog(tab)).toBeVisible();
  expect(downloads).toEqual([]);
  await staleDialog(tab).getByRole("button", { name: "Reload page" }).click();
  await expect(header(tab, second)).toBeVisible();
  await expect(staleDialog(tab)).toBeHidden();
  await expect(tab.getByText("No companies yet")).toBeVisible();
  const again = await fillNewCompany(tab, "Typed After Reload Ltd");
  await again.getByRole("button", { name: "Save" }).click();
  await expect(again).toBeHidden();
  await expect(tab.getByRole("link", { name: "Typed After Reload Ltd" })).toBeVisible();
});

test("records of the active organization cannot be changed under the header of another one", async ({ page, context }) => {
  const { own, second, invite } = await invitedToSecondOrg(page);
  await goTo(page, "Sales", "Companies");
  await createCompany(page, "Own Company Ltd");
  await accept(page, invite);
  const { tab } = await deafTab(context);
  await tab.goto("/");
  await expect(header(tab, second)).toBeVisible();
  await switchTo(page, second, own);
  await expect(header(page, own)).toBeVisible();

  // The page is built for the active organization, the header stays.
  await goTo(tab, "Sales", "Companies");
  await expect(tab.getByRole("link", { name: "Own Company Ltd" })).toBeVisible();
  await expect(header(tab, second)).toBeVisible();
  await tab.getByRole("checkbox", { name: "Select Own Company Ltd" }).check();
  await tab.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(nothingSaved(tab)).toBeVisible();
  await staleDialog(tab).getByRole("button", { name: "Reload page" }).click();
  await expect(header(tab, own)).toBeVisible();
  await expect(tab.getByRole("link", { name: "Own Company Ltd" })).toBeVisible();
});

test("a refused edit keeps what was typed and does not say that the record is gone", async ({ page, context }) => {
  const { own, second, invite } = await invitedToSecondOrg(page);
  await goTo(page, "Sales", "Companies");
  await createCompany(page, "Own Company Ltd");
  const { tab, hear } = await deafTab(context);
  await tab.goto("/directory/companies");
  await tab.getByRole("link", { name: "Own Company Ltd" }).click();
  await tab.getByRole("button", { name: "Edit" }).click();
  await tab.getByLabel("Phone").filter({ visible: true }).fill("+44 20 1");
  await accept(page, invite);
  await expect(header(page, second)).toBeVisible();

  await tab.getByRole("button", { name: "Save" }).click();
  await expect(nothingSaved(tab)).toBeVisible();
  await expect(staleDialog(tab)).toBeVisible();
  await tab.waitForTimeout(1_000); // time for a refresh to replace the page
  await expect(staleDialog(tab)).toBeVisible();
  await expect(tab.getByText("That item no longer exists.")).toHaveCount(0);

  await hear();
  await switchTo(page, second, own);
  await expect(staleDialog(tab)).toBeHidden();
  await expect(tab.getByLabel("Phone").filter({ visible: true })).toHaveValue("+44 20 1");
  await tab.getByRole("button", { name: "Save" }).click();
  await expect(tab.getByText("Company saved").first()).toBeVisible();
});

test("a removed member's export does not open the way for a save into another organization", async ({ page, context }) => {
  const { user, own, second, invite, host } = await invitedToSecondOrg(page);
  await accept(page, invite);
  await goTo(page, "Sales", "Companies");
  await expect(header(page, second)).toBeVisible();
  const other = await context.newPage();
  await other.goto("/directory/companies");
  await expect(header(other, second)).toBeVisible();
  const form = await fillNewCompany(other, "Removed Member Ltd");
  await remove(host, user);

  // The first request after the removal moves the session; the second tab knows nothing of it.
  const downloads: string[] = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));
  await page.getByRole("link", { name: "Export" }).click();
  await expect(staleDialog(page)).toBeVisible();
  expect(downloads).toEqual([]);
  await form.getByRole("button", { name: "Save" }).click();
  await expect(nothingSaved(other)).toBeVisible();
  await expect(staleDialog(other)).toBeVisible();

  // Any other stored value, such as list columns, says nothing about the organization.
  await other.evaluate(() => localStorage.setItem("unrelated", "1"));
  await page.waitForTimeout(1_000); // time for a wrong release
  await expect(staleDialog(page)).toBeVisible();

  await staleDialog(page).getByRole("button", { name: "Reload page" }).click();
  await expect(header(page, own)).toBeVisible();
  await expect(page.getByText("No companies yet")).toBeVisible();
  await staleDialog(other).getByRole("button", { name: "Reload page" }).click();
  await expect(header(other, own)).toBeVisible();
  await host.goto("/directory/companies");
  await expect(host.getByText("No companies yet")).toBeVisible();
});
