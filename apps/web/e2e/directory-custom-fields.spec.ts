import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";

process.loadEnvFile(path.join(__dirname, "../../../.env"));
// Behind UTC all year: a date read as an instant would show the day before.
test.use({ timezoneId: "America/Los_Angeles" });

type Def = { key: string; label: string; type: string; required?: boolean; help?: string; options?: string[] };
type Tx = Parameters<Parameters<ReturnType<typeof drizzle>["transaction"]>[0]>[0];

/** Runs `fn` in the user's organization as the app role, under its RLS context (never the owner role). */
async function inTenant<T>(email: string, fn: (tx: Tx, tenantId: string) => Promise<T>): Promise<T> {
  const db = drizzle({ connection: { connectionString: process.env.DATABASE_URL_APP, max: 1 } });
  try {
    return await db.transaction(async (tx) => {
      const { rows } = await tx.execute<{ tenant_id: string }>(sql`select m.tenant_id from "user" u, user_memberships(u.id) m where u.email = ${email}`);
      await tx.execute(sql`select set_config('app.tenant_id', ${rows[0]!.tenant_id}, true)`);
      return fn(tx, rows[0]!.tenant_id);
    });
  } finally {
    await db.$client.end();
  }
}

/** The settings page for fields is a separate task, so definitions are written directly. */
const define = (email: string, objectType: "company" | "person", defs: Def[]) =>
  inTenant(email, async (tx, tenantId) => {
    for (const [i, d] of defs.entries()) {
      const options = d.options ? JSON.stringify({ options: d.options.map((o) => ({ value: o.toLowerCase(), label: o })) }) : null;
      await tx.execute(sql`
        insert into field_definitions (id, tenant_id, object_type, key, label, type, help_text, required, options, position)
        values (${crypto.randomUUID()}, ${tenantId}, ${objectType}, ${d.key}, ${d.label}, ${d.type}, ${d.help ?? null}, ${d.required ?? false}, ${options}::jsonb, ${i})`);
    }
  });

const storedCompany = (email: string) =>
  inTenant(email, async (tx) => (await tx.execute<{ custom_fields: Record<string, unknown> }>(sql`select custom_fields from companies`)).rows[0]!.custom_fields);

async function pick(scope: Page | Locator, page: Page, label: string, option: string) {
  await scope.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}
/** The value shown next to a label on the record page. Visible only: while a page streams in, a hidden copy exists for a moment. */
const shown = (page: Page, label: string) => page.locator("dl > div").filter({ has: page.getByText(label, { exact: true }) }).locator("dd").filter({ visible: true });

const saveDetails = async (page: Page, toast: string) => {
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
  await expect(page.getByText(toast).first()).toBeVisible();
};

test("company custom fields: create, read, edit one without touching the others", async ({ page }) => {
  const u = await signUpAndLogIn(page, "FieldsCo");
  const name = `Acme ${Date.now()}`;

  // Without definitions the dialog and the record page have no custom field parts.
  await page.goto("/directory/companies");
  await page.getByRole("button", { name: "New company" }).click();
  const dialog = page.getByRole("dialog", { name: "New company" });
  await expect(dialog.getByLabel("Industry")).toBeVisible();
  await expect(dialog.getByLabel("Tier")).toHaveCount(0);

  await define(u.email, "company", [
    { key: "tier", label: "Tier", type: "select", required: true, help: "Set by the account manager", options: ["Gold", "Silver"] },
    { key: "renewal", label: "Renewal", type: "date" },
    { key: "seats", label: "Seats", type: "number" },
    { key: "budget", label: "Budget", type: "money" },
    { key: "kickoff", label: "Kickoff", type: "datetime" },
    { key: "vip", label: "VIP", type: "boolean" },
    { key: "regions", label: "Regions", type: "multi_select", options: ["North", "South", "East"] },
    { key: "remarks", label: "Remarks", type: "long_text" },
    { key: "billing", label: "Billing address", type: "email" },
  ]);

  // The open page does not know the required field yet: the refusal is visible and the field appears.
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Check this value.").first()).toBeVisible();
  await expect(dialog.getByText("Set by the account manager")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await dialog.getByLabel("Billing address").fill("nope");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("This field is required.")).toBeVisible();
  await expect(dialog.getByText("Enter a valid email address.")).toBeVisible();

  await pick(dialog, page, "Tier", "Gold");
  await dialog.getByLabel("Renewal").fill("2027-03-01");
  await dialog.getByLabel("Seats").fill("25");
  await dialog.getByLabel("Budget", { exact: true }).fill("1,250.50");
  await dialog.getByLabel("Kickoff").fill("2027-01-05T09:30");
  await dialog.getByLabel("VIP").check();
  await dialog.getByRole("group", { name: "Regions" }).getByLabel("North").check();
  await dialog.getByRole("group", { name: "Regions" }).getByLabel("South").check();
  await dialog.getByLabel("Remarks").fill("First line\nSecond line");
  await dialog.getByLabel("Billing address").fill("billing@acme.com");
  // A decimal comma is refused at the field, never read as 125000.
  await dialog.getByLabel("Seats").fill("12,50");
  await dialog.getByLabel("Budget", { exact: true }).fill("1.250,50");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Use a point for decimals, for example 12.50. A comma or space only separates thousands.")).toHaveCount(2);
  await dialog.getByLabel("Seats").fill("25");
  await dialog.getByLabel("Budget", { exact: true }).fill("1,250.50");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { name: "Custom fields" })).toBeVisible();
  await expect(shown(page, "Tier")).toHaveText("Gold");
  await expect(shown(page, "Renewal")).toHaveText("1 Mar 2027");
  await expect(shown(page, "Seats")).toHaveText("25");
  await expect(shown(page, "Budget")).toContainText("1,250.50");
  await expect(shown(page, "Kickoff")).toHaveText("5 Jan 2027, 09:30");
  await expect(shown(page, "VIP")).toHaveText("Yes");
  await expect(shown(page, "Regions")).toHaveText("North, South");
  await expect(shown(page, "Billing address")).toHaveText("billing@acme.com");
  await expectNoSeriousA11yViolations(page);
  const created = await storedCompany(u.email);
  expect(created).toMatchObject({ tier: "gold", renewal: "2027-03-01", seats: 25, budget: { amount: "125050" }, vip: true, regions: ["north", "south"] });

  // While the form is open a teammate changes the seats and an admin archives the stored option.
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await inTenant(u.email, async (tx) => {
    await tx.execute(sql`update companies set custom_fields = custom_fields || '{"seats": 99}'::jsonb`);
    await tx.execute(sql`update field_definitions set options = jsonb_set(options, '{options,0,archived}', 'true') where key in ('tier', 'regions')`);
  });
  await expect(page.getByLabel("Renewal").filter({ visible: true })).toHaveValue("2027-03-01");
  // Only the main area scrolls: nothing in the form may stretch the document behind it.
  expect(await page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight)).toBe(0);
  await page.getByLabel("Renewal").filter({ visible: true }).fill("2027-04-01");
  await expectNoSeriousA11yViolations(page);
  await saveDetails(page, "Company saved");
  await expect(shown(page, "Renewal")).toHaveText("1 Apr 2027");
  await expect(shown(page, "Seats")).toHaveText("99");
  expect(await storedCompany(u.email)).toEqual({ ...created, renewal: "2027-04-01", seats: 99 });

  // The archived option is shown while stored, and may stay when the other options change.
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Tier" })).toHaveText("Gold (archived)");
  const regions = page.getByRole("group", { name: "Regions" });
  await regions.getByLabel("East").check();
  await saveDetails(page, "Company saved");
  await expect(shown(page, "Regions")).toHaveText("North, South, East");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await regions.getByLabel("North (archived)").uncheck();
  await page.getByLabel("Remarks").filter({ visible: true }).fill("");
  await saveDetails(page, "Company saved");
  await expect(shown(page, "Tier")).toHaveText("Gold");
  await expect(shown(page, "Regions")).toHaveText("South, East");
  await expect(shown(page, "Remarks")).toHaveText("—");

  // An archived field disappears, its value stays.
  await inTenant(u.email, (tx) => tx.execute(sql`update field_definitions set archived_at = now() where key = 'renewal'`));
  await page.reload();
  await expect(shown(page, "Seats")).toHaveText("99");
  await expect(page.getByText("Renewal", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Seats").filter({ visible: true }).fill("100");
  await saveDetails(page, "Company saved");
  expect(await storedCompany(u.email)).toMatchObject({ renewal: "2027-04-01", seats: 100, tier: "gold" });
});

test("an unfinished date is refused, not saved as empty", async ({ page }) => {
  const u = await signUpAndLogIn(page, "FieldsDate");
  await define(u.email, "company", [
    { key: "kickoff", label: "Kickoff", type: "datetime" },
    { key: "renewal", label: "Renewal", type: "date" },
  ]);
  const name = `Date Co ${Date.now()}`;
  await page.goto("/directory/companies");
  await page.getByRole("button", { name: "New company" }).click();
  const dialog = page.getByRole("dialog", { name: "New company" });
  await dialog.getByLabel("Name").fill(name);
  // Real typing: the browser reports an unfinished date as an empty value.
  await dialog.getByLabel("Kickoff").focus();
  await page.keyboard.type("01192027");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Check this value.")).toBeVisible();
  await dialog.getByLabel("Kickoff").fill("2027-01-19T09:30");
  await dialog.getByLabel("Renewal").fill("2027-03-01");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("link", { name }).click();
  await expect(shown(page, "Kickoff")).toHaveText("19 Jan 2027, 09:30");
  const before = await storedCompany(u.email);

  // Parts: month and day in the order of the locale, year, hour, minute, AM/PM.
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Kickoff").filter({ visible: true }).focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Delete");
  await page.getByLabel("Renewal").filter({ visible: true }).focus();
  await page.keyboard.press("Delete"); // the day or the month, by locale
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator("form").getByText("Check this value.")).toHaveCount(2);
  expect(await storedCompany(u.email)).toEqual(before);

  // Emptying every part removes the value.
  await page.getByLabel("Renewal").filter({ visible: true }).fill("2027-03-01");
  await page.getByLabel("Kickoff").filter({ visible: true }).focus();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Delete");
    await page.keyboard.press("ArrowRight");
  }
  await saveDetails(page, "Company saved");
  await expect(shown(page, "Kickoff")).toHaveText("—");
  expect(await storedCompany(u.email)).toEqual({ renewal: "2027-03-01" });
});

test("a field archived while a form is open does not block saving", async ({ page }) => {
  const u = await signUpAndLogIn(page, "FieldsArch");
  await define(u.email, "company", [{ key: "vip", label: "VIP", type: "boolean" }]);
  const archive = (archived: boolean) =>
    inTenant(u.email, (tx) => tx.execute(sql`update field_definitions set archived_at = ${archived ? sql`now()` : sql`null`}`));
  const name = `Arch Co ${Date.now()}`;

  await page.goto("/directory/companies");
  await page.getByRole("button", { name: "New company" }).click();
  const dialog = page.getByRole("dialog", { name: "New company" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("VIP").check();
  await archive(true);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByLabel("VIP")).toHaveCount(0);
  await expect(dialog.getByLabel("Name")).toHaveValue(name);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await archive(false);
  await page.getByRole("link", { name }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const industry = page.locator("form").getByLabel("Industry"); // the hidden list page behind has an Industry filter
  await industry.fill("Retail");
  await page.getByLabel("VIP").filter({ visible: true }).check();
  await archive(true);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByLabel("VIP").filter({ visible: true })).toHaveCount(0);
  await expect(industry).toHaveValue("Retail");
  await saveDetails(page, "Company saved");
  await expect(page.locator("dl").getByText("Retail")).toBeVisible();
});

test("a field restored while a form is open shows its stored value", async ({ page }) => {
  const u = await signUpAndLogIn(page, "FieldsBack");
  await define(u.email, "company", [{ key: "seats", label: "Seats", type: "number" }, { key: "memo", label: "Memo", type: "text" }]);
  const archive = (archived: boolean) =>
    inTenant(u.email, (tx) => tx.execute(sql`update field_definitions set archived_at = ${archived ? sql`now()` : sql`null`}`));
  const name = `Back Co ${Date.now()}`;

  await page.goto("/directory/companies");
  await page.getByRole("button", { name: "New company" }).click();
  const dialog = page.getByRole("dialog", { name: "New company" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Seats").fill("10");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await archive(true);
  await page.getByRole("link", { name }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const nameInput = page.locator("form").getByLabel("Name").filter({ visible: true });
  await expect(page.getByLabel("Seats").filter({ visible: true })).toHaveCount(0);
  await archive(false);
  await nameInput.fill("");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByLabel("Seats").filter({ visible: true })).toHaveValue("10");
  // Another field is edited, then a teammate changes the restored one: the old 10 must not be sent back.
  await page.locator("form").getByLabel("Memo", { exact: true }).filter({ visible: true }).fill("x");
  await inTenant(u.email, async (tx) => {
    await tx.execute(sql`update companies set custom_fields = custom_fields || '{"seats": 20}'::jsonb`);
    await tx.execute(sql`update field_definitions set label = 'Seat count' where key = 'seats'`); // shows that the refresh arrived
  });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByLabel("Seat count").filter({ visible: true })).toHaveValue("10");
  await nameInput.fill(name);
  await saveDetails(page, "Company saved");
  expect(await storedCompany(u.email)).toEqual({ seats: 20, memo: "x" });
});

test("person custom fields: both dialogs, the record page, and a viewer who only reads", async ({ page }) => {
  const u = await signUpAndLogIn(page, "FieldsPe");
  await define(u.email, "person", [
    { key: "level", label: "Level", type: "select", required: true, options: ["Junior", "Senior"] },
    { key: "birthday", label: "Birthday", type: "date" },
  ]);

  await page.goto("/directory/people");
  await page.getByRole("button", { name: "New person" }).click();
  const dialog = page.getByRole("dialog", { name: "New person" });
  await dialog.getByLabel("First name").fill("Ada");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog.getByText("This field is required.")).toBeVisible();
  await pick(dialog, page, "Level", "Senior");
  await dialog.getByLabel("Birthday").fill("1990-12-10");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("link", { name: /Ada/ }).click();
  await expect(shown(page, "Level")).toHaveText("Senior");
  await expect(shown(page, "Birthday")).toHaveText("10 Dec 1990");

  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Birthday").filter({ visible: true }).fill("");
  await expectNoSeriousA11yViolations(page);
  await saveDetails(page, "Changes saved");
  await expect(shown(page, "Birthday")).toHaveText("—");
  await expect(shown(page, "Level")).toHaveText("Senior");
  const personUrl = page.url();

  // A company page adds people through its own dialog.
  const company = `Beta ${Date.now()}`;
  await page.goto("/directory/companies");
  await page.getByRole("button", { name: "New company" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill(company);
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await page.getByRole("link", { name: company }).click();
  await expect(page.getByRole("heading", { name: "Custom fields" })).toHaveCount(0);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const add = page.getByRole("dialog", { name: "Add person" });
  await add.getByLabel("First name").fill("Grace");
  await add.getByRole("button", { name: "Save" }).click();
  await expect(add.getByText("This field is required.")).toBeVisible();
  await pick(add, page, "Level", "Junior");
  await add.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("list", { name: "People at this company" })).toContainText("Grace");

  await inTenant(u.email, (tx) => tx.execute(sql`update membership_roles set role_id = (select id from roles where key = 'viewer')`));
  await page.goto(personUrl);
  await expect(shown(page, "Level")).toHaveText("Senior");
  await expect(page.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Level").filter({ visible: true })).toHaveCount(0);
});

test("custom field filters: narrow the list, refuse unreadable input, save and reopen as a view, axe", async ({ page }) => {
  const u = await signUpAndLogIn(page, "FilterCo");
  await define(u.email, "company", [
    { key: "tier", label: "Tier", type: "select", options: ["Gold", "Silver"] },
    { key: "seats", label: "Seats", type: "number" },
    { key: "renewal", label: "Renewal", type: "date" },
  ]);
  await page.goto("/directory/companies");
  for (const [name, tier, seats] of [["Gold Ltd", "Gold", "25"], ["Silver Ltd", "Silver", "3"]] as const) {
    await page.getByRole("button", { name: "New company" }).click();
    const dialog = page.getByRole("dialog", { name: "New company" });
    await dialog.getByLabel("Name").fill(name);
    await pick(dialog, page, "Tier", tier);
    await dialog.getByLabel("Seats").fill(seats);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
  }
  const rows = page.getByRole("table", { name: "Companies" }).getByRole("link");
  const panel = page.getByRole("complementary", { name: "Filters" });
  await expect(rows).toHaveCount(2);

  await pick(panel, page, "Tier", "Gold");
  await expect(page).toHaveURL(/cf=tier%3Agold/);
  await expect(rows).toHaveText(["Gold Ltd"]);

  // A decimal comma and a half-typed date are refused at the input and do not change the filter.
  const seats = panel.getByLabel("Seats");
  await seats.fill("1,5");
  await seats.press("Enter");
  await expect(panel.getByRole("alert")).toHaveCount(1);
  await expectNoSeriousA11yViolations(page);
  await seats.fill("");
  await seats.press("Enter");
  const renewal = panel.getByLabel("Renewal");
  await renewal.focus();
  await page.keyboard.type("12");
  await renewal.blur();
  await expect(panel.getByRole("alert")).toHaveText("Check this value.");
  await expect(page).toHaveURL(/cf=tier%3Agold$/);
  await seats.fill("25");
  await seats.press("Enter");
  await expect(page).toHaveURL(/seats%3A25/);
  await expect(rows).toHaveText(["Gold Ltd"]);
  await expectNoSeriousA11yViolations(page);

  await page.getByRole("button", { name: "Views", exact: true }).click();
  await page.getByRole("menuitem", { name: "Save current view…" }).click();
  const save = page.getByRole("dialog", { name: "Save current view…" });
  await save.getByLabel("View name").fill("Big gold");
  await save.getByRole("button", { name: "Save" }).click();
  await expect(save).toBeHidden();
  await page.goto("/directory/companies");
  await expect(rows).toHaveCount(2);
  await page.getByRole("button", { name: "All companies" }).click();
  await page.getByRole("menuitem", { name: "Big gold" }).click();
  await expect(rows).toHaveText(["Gold Ltd"]);
  await expect(panel.getByRole("combobox", { name: "Tier" })).toHaveText("Gold");
  await expect(panel.getByLabel("Seats")).toHaveValue("25");

  // Hostile or stale entries are ignored and not shown as active, and the view picked above is not reopened instead.
  await page.goto("/directory/companies?cf=nope:1,tier:platinum,seats:x");
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/cf=nope/);
  await expect(rows).toHaveCount(2);
  await expect(panel.getByRole("combobox", { name: "Tier" })).toHaveText("Any");
  await expect(panel.getByLabel("Seats")).toHaveValue("");
});

test("custom field filters: Clear empties a refused input", async ({ page }) => {
  const u = await signUpAndLogIn(page, "FilterTwice");
  await define(u.email, "company", [{ key: "seats", label: "Seats", type: "number" }]);
  await page.goto("/directory/companies");
  const panel = page.getByRole("complementary", { name: "Filters" });
  const seats = panel.getByLabel("Seats");

  await seats.fill("1,5");
  await seats.press("Enter");
  await expect(panel.getByRole("alert")).toHaveCount(1);
  await panel.getByRole("button", { name: "Clear filters" }).click();
  await expect(seats).toHaveValue("");
  await expect(panel.getByRole("alert")).toHaveCount(0);

});

test("custom field filters: a second change keeps the pending one", async ({ page }) => {
  const u = await signUpAndLogIn(page, "FilterBoth");
  await define(u.email, "company", [{ key: "seats", label: "Seats", type: "number" }]);
  await page.goto("/directory/companies");
  const panel = page.getByRole("complementary", { name: "Filters" });
  const seats = panel.getByLabel("Seats");

  // Leaving the input applies its filter; the click that leaves it makes a second change at once.
  await seats.fill("25");
  await panel.getByRole("checkbox", { name: "Archived only" }).click();
  await expect(page).toHaveURL(/archived=true/);
  await expect(page).toHaveURL(/cf=seats%3A25/);
  await expect(page.getByRole("link", { name: "Export" })).toHaveAttribute("href", /(?=.*archived=true)(?=.*cf=seats%3A25)/);
});

/** Holds every client request for the companies list that matches, until release(). */
async function hold(page: Page, url: RegExp) {
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route(url, async (route) => {
    await held;
    // A navigation the router dropped may have cancelled the request by now.
    await route.continue().catch(() => {});
  });
  return release;
}

async function seatsList(page: Page, org: string) {
  const u = await signUpAndLogIn(page, org);
  await define(u.email, "company", [{ key: "seats", label: "Seats", type: "number" }]);
  await page.goto("/directory/companies");
  await page.getByRole("button", { name: "New company" }).click();
  const dialog = page.getByRole("dialog", { name: "New company" });
  await dialog.getByLabel("Name").fill("Acme");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  // The row arrives with the refresh after saving, which a filter navigation would drop.
  await expect(page.getByRole("table", { name: "Companies" }).getByRole("link", { name: "Acme" })).toBeVisible();
  const panel = page.getByRole("complementary", { name: "Filters" });
  const exported = page.getByRole("link", { name: "Export" });
  return { panel, exported, seats: panel.getByLabel("Seats") };
}

test("a filter dropped by leaving for a record is not shown after Back", async ({ page }) => {
  const { exported, seats } = await seatsList(page, "DropBack");
  await hold(page, /\/directory\/companies\?.*cf=/);
  await seats.fill("25");
  // Leaving the input asks for the filter; opening the record starts the navigation that drops that request.
  await seats.blur();
  await expect(exported).toHaveAttribute("href", /cf=/);
  await page.getByRole("table", { name: "Companies" }).getByRole("link", { name: "Acme" }).click();
  await expect(page).toHaveURL(/\/directory\/companies\/[0-9a-f-]+$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/directory\/companies$/);
  await expect(seats).toHaveValue("");
  await expect(exported).not.toHaveAttribute("href", /cf=/);
  await expect(page.getByRole("table", { name: "Companies" }).getByRole("link")).toHaveCount(1);
});

test("picking the view on screen while a filter loads drops the filter everywhere", async ({ page }) => {
  const { exported, seats } = await seatsList(page, "DropView");
  await hold(page, /\/directory\/companies\?.*cf=/);
  await seats.fill("25");
  await seats.press("Enter");
  await expect(exported).toHaveAttribute("href", /cf=seats/);
  await page.getByRole("button", { name: "Views", exact: true }).click();
  await page.getByRole("menuitem", { name: "All companies" }).click();
  await expect(seats).toHaveValue("");
  await expect(exported).not.toHaveAttribute("href", /cf=/);
});

test("the empty list's Clear button also empties a refused filter input", async ({ page }) => {
  const { panel, seats } = await seatsList(page, "ClearEmpty");
  await panel.getByRole("checkbox", { name: "Archived only" }).click();
  await expect(page).toHaveURL(/archived=true/);
  await seats.fill("1,5");
  await seats.press("Enter");
  await expect(panel.getByRole("alert")).toHaveCount(1);
  await page.getByRole("table", { name: "Companies" }).getByRole("button", { name: "Clear filters" }).click();
  await expect(seats).toHaveValue("");
  await expect(panel.getByRole("alert")).toHaveCount(0);
});

// The click that leaves the input applies the filter and re-renders the list; it must still do its own job.
test("one mouse click on a company link leaves a filter input and opens the record", async ({ page }) => {
  const { seats } = await seatsList(page, "ClickLink");
  await hold(page, /\/directory\/companies\?.*cf=/);
  await seats.fill("25");
  await page.getByRole("table", { name: "Companies" }).getByRole("link", { name: "Acme" }).click();
  await expect(page).toHaveURL(/\/directory\/companies\/[0-9a-f-]+$/);
});

test("one mouse click on a row checkbox leaves a filter input and selects the row", async ({ page }) => {
  const { seats } = await seatsList(page, "ClickBox");
  await hold(page, /\/directory\/companies\?.*cf=/);
  await seats.fill("25");
  const box = page.getByRole("checkbox", { name: "Select Acme" });
  await box.click();
  // The filter was requested: without this the test would pass even if leaving the input did nothing.
  await expect(page.getByRole("link", { name: "Export", exact: true })).toHaveAttribute("href", /cf=/);
  await expect(box).toBeChecked();
});
