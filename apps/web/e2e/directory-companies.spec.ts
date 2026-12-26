import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";

async function addCompany(page: Page, name: string, domain = "") {
  await page.getByRole("button", { name: "New company" }).click();
  const dialog = page.getByRole("dialog", { name: "New company" });
  await dialog.getByLabel("Name").fill(name);
  if (domain) await dialog.getByLabel("Domain").fill(domain);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
}

test("companies list: create, search, archive/undo, archived filter, sort, validation, a11y", async ({ page }) => {
  await signUpAndLogIn(page, "Companies");
  await page.goto("/directory/companies");
  await expect(page.getByRole("heading", { name: "Companies", level: 1 })).toBeVisible();
  await expect(page.getByText("No companies yet")).toBeVisible();

  // Name is required.
  await page.getByRole("button", { name: "New company" }).click();
  const dialog = page.getByRole("dialog", { name: "New company" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("This field is required.")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();

  await addCompany(page, "Zeta Ltd", "zeta.example.com");
  await addCompany(page, "Alpha Ltd", "alpha.example.com");
  await addCompany(page, "Mid Ltd");
  const table = page.getByRole("table", { name: "Companies" });
  await expect(table.getByRole("link", { name: "Alpha Ltd" })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // Sort by Name toggles order.
  const names = () => table.getByRole("link").allTextContents();
  expect(await names()).toEqual(["Alpha Ltd", "Mid Ltd", "Zeta Ltd"]);
  await table.getByRole("button", { name: "Name" }).click();
  await expect(page).toHaveURL(/dir=desc/);
  await expect.poll(names).toEqual(["Zeta Ltd", "Mid Ltd", "Alpha Ltd"]);
  await page.goto("/directory/companies");

  // Search by name, by domain, and no match.
  const search = page.getByRole("searchbox", { name: "Search" });
  await search.fill("Alpha");
  await expect(table.getByRole("link")).toHaveCount(1);
  await search.fill("zeta.example");
  await expect(table.getByRole("link", { name: "Zeta Ltd" })).toBeVisible();
  await search.fill("nothing-matches-this");
  await expect(page.getByText("No companies match")).toBeVisible();
  await page.getByRole("table", { name: "Companies" }).getByRole("button", { name: "Clear filters" }).click();
  await expect(table.getByRole("link")).toHaveCount(3);

  // Archive two rows, Undo brings them back.
  await table.getByRole("checkbox", { name: "Select Alpha Ltd" }).check();
  await table.getByRole("checkbox", { name: "Select Mid Ltd" }).check();
  await page.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByText("2 archived", { exact: true })).toBeVisible();
  await expect(table.getByRole("link")).toHaveCount(1);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(table.getByRole("link")).toHaveCount(3);

  // Archived only lists the archived company and no active one.
  await table.getByRole("checkbox", { name: "Select Mid Ltd" }).check();
  await page.getByRole("button", { name: "Archive" }).click();
  await expect(table.getByRole("link", { name: "Mid Ltd" })).toBeHidden();
  await page.getByRole("checkbox", { name: "Archived only" }).first().click(); // URL-driven, so check() would read the state too early
  await expect(page).toHaveURL(/archived=/);
  await expect(table.getByRole("link", { name: "Mid Ltd" })).toBeVisible();
  await expect(table.getByText("Archived", { exact: true })).toBeVisible();
  await expect(table.getByRole("link", { name: "Alpha Ltd" })).toBeHidden();
});

test("companies: ?new=1 opens the New company dialog once", async ({ page }) => {
  await signUpAndLogIn(page, "NewLink");
  const dialog = page.getByRole("dialog", { name: "New company" });
  await page.goto("/directory/companies");
  await page.goto("/directory/companies?new=1");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/directory\/companies$/);
  await page.reload();
  await expect(page.getByRole("button", { name: "New company" })).toBeVisible();
  await expect(dialog).toBeHidden();
  await page.goBack();
  await expect(dialog).toBeHidden();
});

test("companies: leaving the search box applies what was typed", async ({ page }) => {
  await signUpAndLogIn(page, "SearchBlur");
  await page.addInitScript(() => {
    const real = window.setTimeout.bind(window);
    window.setTimeout = ((f: TimerHandler, ms?: number, ...a: unknown[]) => real(f, ms === 300 ? 30_000 : ms, ...a)) as typeof window.setTimeout;
  });
  await page.goto("/directory/companies");
  const box = page.getByRole("searchbox", { name: "Search" });
  await box.fill("zz");
  await box.blur();
  await expect(page).toHaveURL(/q=zz/);
  await expect(box).toHaveValue("zz");
});
