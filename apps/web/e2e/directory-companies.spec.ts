import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";

process.loadEnvFile(path.join(__dirname, "../../../.env"));

/** "Co 001".."Co <count>", written as the app role under the organization's RLS context (never the owner role). */
async function insertCompanies(email: string, count: number) {
  const db = drizzle({ connection: { connectionString: process.env.DATABASE_URL_APP, max: 1 } });
  try {
    await db.transaction(async (tx) => {
      const { rows } = await tx.execute<{ tenant_id: string; user_id: string }>(
        sql`select m.tenant_id, u.id as user_id from "user" u, user_memberships(u.id) m where u.email = ${email}`,
      );
      await tx.execute(sql`select set_config('app.tenant_id', ${rows[0]!.tenant_id}, true)`);
      await tx.execute(sql`
        insert into companies (id, tenant_id, owner_id, name)
        select gen_random_uuid(), ${rows[0]!.tenant_id}, ${rows[0]!.user_id}, 'Co ' || lpad(n::text, 3, '0') from generate_series(1, ${count}::int) n`);
    });
  } finally {
    await db.$client.end();
  }
}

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

test("companies: the search box keeps the focus while the results change", async ({ page }) => {
  const { email } = await signUpAndLogIn(page, "SearchFocus");
  await insertCompanies(email, 12);
  await page.goto("/directory/companies");
  const box = page.getByRole("searchbox", { name: "Search" });
  const links = page.getByRole("table", { name: "Companies" }).getByRole("link");
  await box.click();
  await box.pressSequentially("Co 01");
  await expect(links).toHaveCount(3); // Co 010, 011, 012
  await expect(box).toBeFocused();
  await box.pressSequentially("2");
  await expect(links).toHaveCount(1);
  await expect(box).toBeFocused();
  await box.fill("nothing-matches-this");
  await expect(page.getByText("No companies match")).toBeVisible();
  await expect(box).toBeFocused();
});

test("companies: Load more keeps the focus, and hands it to the new rows when nothing is left", async ({ page }) => {
  const { email } = await signUpAndLogIn(page, "LoadMore");
  await insertCompanies(email, 101); // pages of 50
  await page.goto("/directory/companies");
  const table = page.getByRole("table", { name: "Companies" });
  const more = page.getByRole("button", { name: "Load more" });
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(table.getByRole("link")).toHaveCount(100);
  await expect(more).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(table.getByRole("link")).toHaveCount(101);
  await expect(more).toHaveCount(0);
  await expect(table.getByRole("link", { name: "Co 101", exact: true })).toBeFocused();
});

test("companies: Export selected takes the view of the rows on screen, not one still loading", async ({ page }) => {
  await signUpAndLogIn(page, "HeldExportCo");
  await page.goto("/directory/companies");
  await addCompany(page, "Shown Ltd");
  await page.getByRole("checkbox", { name: "Select Shown Ltd" }).check();
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route(/\/directory\/companies\?.*archived=true/, async (route) => {
    await held;
    await route.continue().catch(() => {});
  });
  const archived = page.getByRole("complementary", { name: "Filters" }).getByRole("checkbox", { name: "Archived only" });
  await archived.click();
  await expect(archived).toBeChecked();
  const exported = page.getByRole("link", { name: "Export selected" });
  await expect(exported).toHaveAttribute("href", /ids=/);
  await expect(exported).not.toHaveAttribute("href", /archived=true/);
  release();
  await expect(page).toHaveURL(/archived=true/);
});
