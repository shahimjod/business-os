import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { clickAuth, PASSWORD, signUpAndLogIn, uniqueStamp } from "./helpers/auth";
import { addMember } from "./helpers/qa-member";

async function addCompany(page: Page, name: string, domain: string) {
  await page.goto("/directory/companies?new=1");
  const dialog = page.getByRole("dialog", { name: "New company" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Domain").fill(domain);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
}

async function addPerson(page: Page, firstName: string, lastName: string) {
  await page.goto("/directory/people?new=1");
  const dialog = page.getByRole("dialog", { name: "New person" });
  await dialog.getByLabel("First name").fill(firstName);
  await dialog.getByLabel("Last name").fill(lastName);
  await dialog.getByRole("button", { name: "Create person" }).click();
  await expect(dialog).toBeHidden();
}

test("duplicates: find, merge, undo, merge from two rows, and a Member sees no Merge", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const owner = await signUpAndLogIn(page, "Merge");
  const domain = `acme-${uniqueStamp()}.example.com`;

  await page.goto("/directory/companies/duplicates");
  await expect(page.getByRole("heading", { name: "No duplicates found" })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await addCompany(page, "Acme", domain);
  await addCompany(page, "Acme Inc", domain);
  await page.goto("/crm/deals?new=1");
  const newDeal = page.getByRole("dialog", { name: "New deal" });
  await newDeal.getByLabel("Name", { exact: true }).fill("Renewal");
  await newDeal.getByRole("combobox", { name: "Company" }).click();
  await page.getByRole("option", { name: "Acme Inc" }).click();
  await newDeal.getByRole("button", { name: "Create deal", exact: true }).click();
  await expect(page).toHaveURL(/\/crm\/deals\/[0-9a-f-]{36}$/);
  const dealUrl = page.url();

  // Find the pair from the list.
  await page.goto("/directory/companies");
  await page.getByRole("link", { name: "Find duplicates" }).click();
  const group = page.getByRole("region", { name: `Same domain: ${domain}` });
  const mergedUrl = (await group.getByRole("link", { name: /^Acme Inc/ }).getAttribute("href"))!;
  await expectNoSeriousA11yViolations(page);

  // Keyboard: Escape closes the dialog and focus returns to Merge.
  const mergeButton = group.getByRole("button", { name: "Merge", exact: true });
  await mergeButton.click();
  const dialog = page.getByRole("dialog", { name: "Merge two companies" });
  await expect(dialog.getByRole("button", { name: "Merge", exact: true })).toBeDisabled();
  await expectNoSeriousA11yViolations(page);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(mergeButton).toBeFocused();

  // A second tab that still shows the pair when the first one has merged it.
  const stale = await page.context().newPage();
  await stale.goto("/directory/companies/duplicates");

  await mergeButton.click();
  await dialog.getByRole("radio", { name: /^Acme(?! Inc)/ }).check();
  await dialog.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(page.getByText("Merged into Acme", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No duplicates found" })).toBeVisible();
  // The card left with its Merge button; the heading takes the focus.
  await expect(page.getByRole("heading", { name: "Duplicate companies" })).toBeFocused();

  // Refused there, and that page then shows what is true.
  await stale.getByRole("button", { name: "Merge", exact: true }).click();
  const staleDialog = stale.getByRole("dialog", { name: "Merge two companies" });
  await staleDialog.getByRole("radio", { name: /^Acme Inc/ }).check();
  await staleDialog.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(stale.getByText("This record was merged into another one.", { exact: true })).toBeVisible();
  await expect(stale.getByRole("heading", { name: "No duplicates found" })).toBeVisible();

  // The deal is on the kept record.
  await page.goto(dealUrl);
  await expect(page.getByRole("main").getByRole("link", { name: "Acme", exact: true })).toBeVisible();

  // The merged record says where it went, offers no Restore, and undoes the merge.
  await page.goto(mergedUrl);
  await expect(page.getByText("Merged into Acme", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Restore" })).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);
  await stale.goto(mergedUrl);
  await expect(stale.getByRole("button", { name: "Undo merge" })).toBeVisible();
  await page.getByRole("button", { name: "Undo merge" }).click();
  await expect(page.getByText("Merge undone", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Archive", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Acme Inc", level: 1 })).toBeFocused();
  await stale.getByRole("button", { name: "Undo merge" }).click();
  await expect(stale.getByRole("button", { name: "Undo merge" })).toHaveCount(0);
  await stale.close();
  await page.goto(dealUrl);
  await expect(page.getByRole("main").getByRole("link", { name: "Acme Inc", exact: true })).toBeVisible();

  // From two selected rows, then the toast's Undo.
  await page.goto("/directory/companies");
  const table = page.getByRole("table", { name: "Companies" });
  await table.getByRole("checkbox", { name: "Select Acme", exact: true }).check();
  await expect(page.getByRole("button", { name: "Merge", exact: true })).toHaveCount(0);
  await table.getByRole("checkbox", { name: "Select Acme Inc" }).check();
  await page.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(dialog.getByRole("radio", { name: /^Acme(?! Inc).*\d:\d\d:\d\d.*[AP]M/ })).toBeVisible();
  await dialog.getByRole("radio", { name: /^Acme(?! Inc)/ }).check();
  await dialog.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(table.getByRole("link")).toHaveCount(1);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(table.getByRole("link")).toHaveCount(2);

  // People use the same dialog.
  await addPerson(page, "Ada", "Lovelace");
  await addPerson(page, "Ada", "Byron");
  await page.goto("/directory/people");
  const people = page.getByRole("table", { name: "People" });
  await people.getByRole("checkbox", { name: "Select Lovelace, Ada" }).check();
  await people.getByRole("checkbox", { name: "Select Byron, Ada" }).check();
  await page.getByRole("button", { name: "Merge", exact: true }).click();
  const personDialog = page.getByRole("dialog", { name: "Merge two people" });
  await expect(personDialog.getByRole("radio", { name: /^Lovelace.*Merge User.*[AP]M/ })).toBeVisible();
  await personDialog.getByRole("radio", { name: /^Lovelace/ }).check();
  await personDialog.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(people.getByRole("link")).toHaveCount(1);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(people.getByRole("link")).toHaveCount(2);

  // A Member of the same organization.
  const member = await addMember(page, browser, "Merge Member");
  await page.goto("/directory/companies/duplicates");
  await group.getByRole("button", { name: "Merge", exact: true }).click();
  await dialog.getByRole("radio", { name: /^Acme(?! Inc)/ }).check();
  await dialog.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No duplicates found" })).toBeVisible();
  await addCompany(page, "Globex", `g-${domain}`);
  await addCompany(page, "Globex Ltd", `g-${domain}`);

  const context = await browser.newContext();
  const m = await context.newPage();
  await m.goto("/login");
  await m.getByLabel("Work email").fill(member.email);
  await m.getByLabel("Password").fill(PASSWORD);
  await clickAuth(m, "Log in");
  await expect(m.getByRole("heading", { name: "Home", level: 1 })).toBeVisible();
  const switcher = m.getByRole("button", { name: /^Organization: / });
  if (!(await switcher.textContent())?.includes(owner.orgName)) {
    await switcher.click();
    await m.getByRole("menuitemradio", { name: owner.orgName }).click();
  }
  await expect(m.getByRole("button", { name: `Organization: ${owner.orgName}` })).toBeVisible();

  await m.goto("/directory/companies/duplicates");
  await expect(m.getByRole("region", { name: `Same domain: g-${domain}` })).toBeVisible();
  await expect(m.getByRole("button", { name: "Merge", exact: true })).toHaveCount(0);
  await expectNoSeriousA11yViolations(m);
  await m.goto("/directory/companies");
  await m.getByRole("checkbox", { name: "Select Globex", exact: true }).check();
  await m.getByRole("checkbox", { name: "Select Globex Ltd" }).check();
  await expect(m.getByRole("region", { name: "2 selected" })).toBeVisible();
  await expect(m.getByRole("button", { name: "Merge", exact: true })).toHaveCount(0);
  await m.goto(mergedUrl);
  await expect(m.getByText("Merged into Acme", { exact: true })).toBeVisible();
  await expect(m.getByRole("button", { name: /Undo|Restore/ })).toHaveCount(0);
  await context.close();
});
