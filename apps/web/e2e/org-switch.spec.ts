import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";
import { latestEmailTo } from "./helpers/mailpit";
import { openPalette } from "./helpers/palette";

const header = (page: Page, org: string) => page.getByRole("button", { name: `Organization: ${org}` });
const nav = (page: Page, link: string) => page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: link, exact: true });
const companies = (page: Page) => page.getByRole("heading", { name: "Companies", level: 1 });
const staleDialog = (page: Page) => page.getByRole("dialog", { name: "You switched organization" });

async function fillNewCompany(page: Page, name: string) {
  await page.getByRole("button", { name: "New company" }).click();
  const dialog = page.getByRole("dialog", { name: "New company" });
  await dialog.getByLabel("Name").fill(name);
  return dialog;
}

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
  await hostContext.close();
  const invite = (await latestEmailTo(own.email)).links.find((l) => /\/invite\/[A-Za-z0-9_-]+$/.test(l))!;
  return { own: own.orgName, second, invite };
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
  await nav(page, "Directory").click();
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
  await nav(page, "Directory").click();
  await expect(page.getByRole("link", { name: "Second Org Ltd" })).toBeVisible();
});

test("joining through an invitation while signed in shows the joined organization, also after Back", async ({ page }) => {
  const { second, invite } = await invitedToSecondOrg(page);
  await nav(page, "Directory").click();
  await expect(companies(page)).toBeVisible();
  await accept(page, invite);
  await expect(header(page, second)).toBeVisible();
  await page.goBack(); // the invitation
  await page.goBack(); // Companies, last seen in the first organization
  await expect(companies(page)).toBeVisible();
  await expect(header(page, second)).toBeVisible();
});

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
  await expect(staleDialog(other)).toBeVisible();
  const save = other.getByRole("dialog", { name: "New company", includeHidden: true }).getByRole("button", { name: "Save", includeHidden: true });
  await expect(save.click({ timeout: 2_000 })).rejects.toThrow(/intercepts pointer events/);

  // Switching back releases the other tab with its input, and the record lands in the organization it shows.
  await switchTo(page, second, own);
  await expect(header(page, own)).toBeVisible();
  await expect(staleDialog(other)).toBeHidden();
  await expect(form.getByLabel("Name")).toHaveValue("Typed Before Switch Ltd");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  await expect(other.getByRole("link", { name: "Typed Before Switch Ltd" })).toBeVisible();

  // The other tab is blocked before the server changes the session.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("/", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await switchTo(page, own, second);
  await expect(staleDialog(other)).toBeVisible();
  release();
  await expect(header(page, second)).toBeVisible();

  // Reloading continues in the new organization.
  await staleDialog(other).getByRole("button", { name: "Reload page" }).click();
  await expect(header(other, second)).toBeVisible();
  await expect(staleDialog(other)).toBeHidden();
  await expect(other.getByRole("link", { name: "Typed Before Switch Ltd" })).toHaveCount(0);
});
