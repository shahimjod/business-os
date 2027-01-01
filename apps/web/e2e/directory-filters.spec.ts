import path from "node:path";
import { expect, test } from "@playwright/test";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";

process.loadEnvFile(path.join(__dirname, "../../../.env"));

/** Alpha and Beta in Bengaluru (only Alpha has a phone), Gamma in Riyadh; written as the app role under the organization's RLS context. */
async function insertCompanies(email: string) {
  const db = drizzle({ connection: { connectionString: process.env.DATABASE_URL_APP, max: 1 } });
  try {
    await db.transaction(async (tx) => {
      const { rows } = await tx.execute<{ tenant_id: string; user_id: string }>(
        sql`select m.tenant_id, u.id as user_id from "user" u, user_memberships(u.id) m where u.email = ${email}`,
      );
      const { tenant_id, user_id } = rows[0]!;
      await tx.execute(sql`select set_config('app.tenant_id', ${tenant_id}, true)`);
      await tx.execute(sql`
        insert into companies (id, tenant_id, owner_id, name, phone, address)
        select gen_random_uuid(), ${tenant_id}, ${user_id}, v.name, v.phone, jsonb_build_object('city', v.city, 'country', v.country)
        from (values ('Alpha', '123', 'Bengaluru', 'IN'), ('Beta', null, 'Bengaluru', 'IN'), ('Gamma', null, 'Riyadh', 'SA')) v (name, phone, city, country)`);
    });
  } finally {
    await db.$client.end();
  }
}

test("the + menu in the top bar: create a company from another page, keyboard, axe", async ({ page }) => {
  await signUpAndLogIn(page, "PlusMenu");
  const plus = page.getByRole("button", { name: "Create", exact: true });
  await plus.click();
  await expect(page.getByRole("menuitem")).toHaveText(["New company", "New person", "New deal", "New task"]);
  await expectNoSeriousA11yViolations(page);
  await page.keyboard.press("Escape");
  await expect(plus).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "New company" })).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "New company" });
  await dialog.getByLabel("Name").fill("Plus Ltd");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("table", { name: "Companies" }).getByRole("link", { name: "Plus Ltd" })).toBeVisible();
});

test("field filters: search the fields, apply, export, save as a view, reopen, clear, axe", async ({ page }) => {
  const { email } = await signUpAndLogIn(page, "FieldFilters");
  await insertCompanies(email);
  await page.goto("/directory/companies");
  const panel = page.getByRole("complementary", { name: "Filters" });
  const names = page.getByRole("table", { name: "Companies" }).getByRole("link");
  await expect(names).toHaveText(["Alpha", "Beta", "Gamma"]);

  // The search narrows the fields; ticking one opens its condition and keeps the focus.
  const city = panel.getByRole("checkbox", { name: "City" });
  await panel.getByLabel("Search fields").fill("cit");
  await expect(panel.getByRole("checkbox", { name: "Domain" })).toHaveCount(0);
  await city.press("Space");
  await expect(city).toBeFocused();
  await panel.getByLabel("Search fields").fill("");

  // Without a value nothing is applied; typing alone applies nothing either, Enter does.
  const value = panel.getByRole("textbox", { name: "Value for City" });
  await panel.getByRole("button", { name: "Apply" }).click();
  await expect(panel.getByText("This field is required.")).toBeVisible();
  await expect(value).toBeFocused();
  await value.fill("GALU");
  await expect(page).toHaveURL(/\/directory\/companies$/);
  await value.press("Enter");
  await expect(page).toHaveURL(/f=city%3Acontains%3AGALU$/);
  await expect(names).toHaveText(["Alpha", "Beta"]);
  await expectNoSeriousA11yViolations(page);

  // A second condition, with Apply; the export has the same records.
  await panel.getByRole("checkbox", { name: "Phone" }).check();
  await panel.getByRole("combobox", { name: "Condition for Phone" }).click();
  await page.getByRole("option", { name: "is empty" }).click();
  await panel.getByRole("button", { name: "Apply" }).click();
  await expect(names).toHaveText(["Beta"]);
  const csv = await (await page.request.get((await page.getByRole("link", { name: "Export" }).getAttribute("href"))!)).text();
  expect(csv).toContain("Beta");
  expect(csv).not.toMatch(/Alpha|Gamma/);

  // Saved as a view, cleared, reopened.
  await page.getByRole("button", { name: "Views", exact: true }).click();
  await page.getByRole("menuitem", { name: "Save current view…" }).click();
  const save = page.getByRole("dialog", { name: "Save current view…" });
  await save.getByLabel("View name").fill("No phone");
  await save.getByRole("button", { name: "Save" }).click();
  await expect(save).toBeHidden();
  await panel.getByRole("button", { name: "Clear filters" }).click();
  await expect(names).toHaveText(["Alpha", "Beta", "Gamma"]);
  await expect(city).not.toBeChecked();
  await page.getByRole("button", { name: /^(Views|All companies)$/ }).click();
  await page.getByRole("menuitem", { name: "No phone" }).click();
  await expect(names).toHaveText(["Beta"]);
  await expect(value).toHaveValue("GALU");

  // Unticking removes the condition at once; a folded group keeps the rest.
  await city.uncheck();
  await expect(names).toHaveText(["Beta", "Gamma"]);
  await panel.getByRole("button", { name: "Filter by fields" }).click();
  await expect(city).toBeHidden();
  await panel.getByRole("button", { name: "Filter by fields" }).click();

  // Small screen: the same panel in the sheet, with the count on its button.
  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByRole("button", { name: /^Filters/ }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("checkbox", { name: "Country" }).check();
  await sheet.getByRole("textbox", { name: "Value for Country" }).fill("india");
  await sheet.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/country%3Acontains%3Aindia/);
  await expectNoSeriousA11yViolations(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoSeriousA11yViolations(page);
  await page.keyboard.press("Escape");
  await expect(names).toHaveText(["Beta"]);
});
