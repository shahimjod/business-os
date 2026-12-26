import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn, uniqueStamp } from "./helpers/auth";

async function createPerson(page: Page, first: string, opts: { email?: string; company?: string } = {}) {
  await page.getByRole("button", { name: "New person" }).click();
  const dialog = page.getByRole("dialog", { name: "New person" });
  await dialog.getByLabel("First name").fill(first);
  if (opts.email) await dialog.getByLabel("Email").fill(opts.email);
  if (opts.company) {
    await dialog.getByRole("combobox", { name: "Company" }).click();
    await page.getByRole("option", { name: opts.company }).click();
  }
  await dialog.getByRole("button", { name: "Create person" }).click();
  return dialog;
}

test("people: create linked to a company, search, validation, company filter, bulk archive and undo, axe", async ({ page }) => {
  await signUpAndLogIn(page, "People");
  const stamp = uniqueStamp();
  const company = `Acme ${stamp}`;

  await page.goto("/directory/companies");
  await page.getByRole("button", { name: "New company" }).click();
  const cd = page.getByRole("dialog", { name: "New company" });
  await cd.getByLabel("Name").fill(company);
  await cd.getByRole("button", { name: "Save" }).click();
  await expect(cd).toBeHidden();

  await page.goto("/directory/people");
  const email = `ada-${stamp}@example.com`;
  await createPerson(page, `Ada${stamp}`, { email, company });
  const row = page.getByRole("row", { name: new RegExp(`Ada${stamp}`) });
  await expect(row).toContainText(company);
  await createPerson(page, `Bob${stamp}`);
  await expect(page.getByRole("row", { name: new RegExp(`Bob${stamp}`) })).toBeVisible();

  // invalid email shows a field error
  const dialog = await createPerson(page, `Bad${stamp}`, { email: "not-an-email" });
  await expect(dialog.getByText("Enter a valid email address.")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();

  // the list filters while typing, without Enter
  await page.getByRole("searchbox", { name: "Search people" }).fill(`nobody${stamp}`);
  await expect(page).toHaveURL(/q=nobody/);
  await expect(page.getByRole("row", { name: new RegExp(`Ada${stamp}`) })).toHaveCount(0);

  // search by email
  await page.getByRole("searchbox", { name: "Search people" }).fill(email);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/q=/);
  await expect(page.getByRole("row", { name: new RegExp(`Ada${stamp}`) })).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(`Bob${stamp}`) })).toHaveCount(0);

  // company filter chip
  await page.goto("/directory/people");
  const href = await page.getByRole("row", { name: new RegExp(`Ada${stamp}`) }).getByRole("link", { name: company }).getAttribute("href");
  const companyId = href!.split("/").pop()!;
  await page.goto(`/directory/people?company=${companyId}`);
  await expect(page.getByText(`Company: ${company}`)).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(`Bob${stamp}`) })).toHaveCount(0);
  await page.getByRole("button", { name: "Remove company filter" }).click();
  await expect(page.getByRole("row", { name: new RegExp(`Bob${stamp}`) })).toBeVisible();

  // bulk archive then undo
  await page.getByRole("checkbox", { name: new RegExp(`Select .*Ada${stamp}`) }).check();
  await page.getByRole("checkbox", { name: new RegExp(`Select .*Bob${stamp}`) }).check();
  await page.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByText("2 archived", { exact: true })).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(`Ada${stamp}`) })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("row", { name: new RegExp(`Ada${stamp}`) })).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(`Bob${stamp}`) })).toBeVisible();

  await expectNoSeriousA11yViolations(page);
});

test("people: ?new=1 opens the New person dialog once", async ({ page }) => {
  await signUpAndLogIn(page, "NewLink");
  const dialog = page.getByRole("dialog", { name: "New person" });
  await page.goto("/directory/people");
  await page.goto("/directory/people?new=1");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/directory\/people$/);
  await page.reload();
  await expect(page.getByRole("button", { name: "New person" })).toBeVisible();
  await expect(dialog).toBeHidden();
  await page.goBack();
  await expect(dialog).toBeHidden();
});

test("people search keeps what is typed while an earlier search is still loading", async ({ page }) => {
  await signUpAndLogIn(page, "SlowSearch");
  await page.goto("/directory/people");
  // The answer for "ab" arrives after "c" was typed.
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route(/\/directory\/people\?.*q=ab(&|$)/, async (route) => {
    await held;
    await route.continue();
  });
  const box = page.getByRole("searchbox", { name: "Search people" });
  const first = page.waitForRequest(/q=ab(&|$)/);
  await box.pressSequentially("ab");
  await first;
  await box.pressSequentially("c");
  release(); // within the 300 ms before "abc" is asked for
  await expect(page).toHaveURL(/q=abc/);
  await page.waitForTimeout(2000);
  await expect(box).toHaveValue("abc");
  await expect(page).toHaveURL(/q=abc/);
});
