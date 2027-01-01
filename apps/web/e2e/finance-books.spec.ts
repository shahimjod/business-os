import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { clickAuth, PASSWORD, signUpAndLogIn } from "./helpers/auth";
import { addMember } from "./helpers/qa-member";

process.loadEnvFile(path.join(__dirname, "../../../.env"));

const toast = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true }).first(); // Radix duplicates toast text in an announcer
const field = (scope: Page | Locator, label: string) => scope.getByLabel(label, { exact: true });

/** No screen posts yet, so the entry is written directly: as the app role, in the user's organization (never the owner role). */
async function postEntry(email: string, amounts: [code: string, amount: number][]): Promise<void> {
  const db = drizzle({ connection: { connectionString: process.env.DATABASE_URL_APP, max: 1 } });
  try {
    await db.transaction(async (tx) => {
      const { rows } = await tx.execute<{ id: string; tenant_id: string }>(sql`select u.id, m.tenant_id from "user" u, user_memberships(u.id) m where u.email = ${email}`);
      const { id: userId, tenant_id: tenantId } = rows[0]!;
      await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
      const entryId = crypto.randomUUID();
      const total = amounts.reduce((sum, [, a]) => sum + Math.max(a, 0), 0);
      await tx.execute(sql`
        insert into journal_entries (id, tenant_id, entry_no, entry_date, currency, source_type, source_id, memo, created_by, line_count, total)
        values (${entryId}, ${tenantId}, 'JE-2026-0001', '2026-06-30', 'USD', 'e2e', ${crypto.randomUUID()}, 'First sale', ${userId}, ${amounts.length}, ${total})`);
      for (const [i, [code, amount]] of amounts.entries()) {
        await tx.execute(sql`
          insert into journal_lines (id, tenant_id, entry_id, account_id, position, amount, currency, currency_amount)
          select ${crypto.randomUUID()}, ${tenantId}, ${entryId}, id, ${i}, ${amount}, 'USD', ${amount} from ledger_accounts where code = ${code}`);
      }
    });
  } finally {
    await db.$client.end();
  }
}

async function pickCountry(page: Page, name: string) {
  await page.getByRole("combobox", { name: "Country" }).click();
  await page.getByPlaceholder("Search…").fill(name);
  await page.getByRole("option", { name, exact: true }).click();
  await expect(page.getByPlaceholder("Search…")).toHaveCount(0); // closed: the next list has the same placeholder
}

test("owner sets up the books and sees accounts that add up to 0, and a journal with debit and credit", async ({ page }) => {
  const u = await signUpAndLogIn(page, "Books");

  // Without books every Finance page leads to the setup form.
  await page.goto("/finance/accounts");
  await expect(page).toHaveURL(/\/finance$/);
  await expect(page.getByRole("heading", { name: "Set up your books", level: 1 })).toBeVisible();
  await expect(field(page, "Legal name")).toHaveCount(0); // the country comes first
  await expectNoSeriousA11yViolations(page);

  // Saudi Arabia: what the server refuses appears at its field.
  await pickCountry(page, "Saudi Arabia");
  await expect(page.getByText("Both come from your organization settings and cannot be changed after setup.")).toBeVisible();
  await page.getByRole("button", { name: "Set up books" }).click();
  await expect(field(page, "Legal name")).toHaveAccessibleDescription(/This field is required\./);
  await expect(field(page, "Legal name")).toBeFocused();
  const arabic = page.getByRole("group", { name: "Address in Arabic" });
  await expect(arabic.getByLabel("District")).toHaveAccessibleDescription("This field is required.");
  await field(page, "Legal name").fill("Acme Trading");
  for (const address of [page.getByRole("group", { name: "Address in English" }), arabic]) {
    for (const part of ["Street", "Building number", "District", "City", "Postal code"]) await address.getByLabel(part).fill("1234");
  }
  await field(page, "VAT number").fill("123456789012345");
  await page.getByRole("button", { name: "Set up books" }).click();
  await expect(field(page, "VAT number")).toHaveAccessibleDescription(/Enter 15 digits that start and end with 3\./);
  await expect(field(page, "Legal name in Arabic")).toHaveAccessibleDescription(/This field is required\./);
  await expect(page.getByRole("combobox", { name: "Country" })).toHaveAccessibleDescription(/Saudi books need SAR as currency/);
  await expectNoSeriousA11yViolations(page);

  // India: this organization has another currency and financial year.
  await pickCountry(page, "India");
  await pickState(page, page, "KARNATAKA");
  await field(page, "PIN code").fill("560001");
  await page.getByRole("button", { name: "Set up books" }).click();
  await expect(page.getByRole("combobox", { name: "Country" })).toHaveAccessibleDescription(/Indian books need INR as currency and a financial year that starts in April\./);

  // Another country needs less.
  await pickCountry(page, "Germany");
  await field(page, "Tax number (optional)").fill("DE123456789");
  await field(page, "Street").fill("Hauptstr. 1");
  await field(page, "City").fill("Berlin");
  for (const part of ["Building number", "District", "Postal code"]) await field(page, `${part} (optional)`).fill("");
  await page.getByRole("button", { name: "Set up books" }).click();
  await expect(toast(page, "Your books are set up")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Books", level: 1 })).toBeVisible();
  await expect(page.getByText("Hauptstr. 1, Berlin, Germany")).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // Settings and first number.
  await page.getByRole("button", { name: "Edit books" }).click();
  const edit = page.getByRole("dialog", { name: "Edit books" });
  await field(edit, "Quote prefix").fill("inv");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(field(edit, "Quote prefix")).toHaveAccessibleDescription(/different for each document type/);
  await expectNoSeriousA11yViolations(page);
  await field(edit, "Quote prefix").fill("off");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  await expect(page.getByText("INV, CN, OFF")).toBeVisible();
  await page.getByRole("button", { name: "Edit books" }).click();
  await field(edit, "Payment terms in days").fill("14");
  await field(edit, "Lock date").fill("2025-12-31");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  await page.reload();
  await expect(page.getByText("14 days", { exact: true })).toBeVisible();
  await expect(page.getByText("Dec 31, 2025", { exact: true })).toBeVisible();
  await field(page, "Next number").fill("00042");
  await page.getByRole("button", { name: "Save first number" }).click();
  await expect(toast(page, /^The series starts with INV-\d{4}-0042$/)).toBeVisible();

  await field(page, "Document type").click();
  await page.getByRole("option", { name: "Debit note" }).click();
  await field(page, "Next number").fill("7");
  await page.getByRole("button", { name: "Save first number" }).click();
  await expect(toast(page, /^The series starts with DN-\d{4}-0007$/)).toBeVisible();

  // Thirteen accounts.
  await page.getByRole("link", { name: "Accounts", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Accounts", level: 1 })).toBeVisible();
  const rows = page.getByRole("table", { name: "Accounts" }).locator("tbody tr");
  await expect(rows).toHaveCount(13);
  await expect(page.getByText("Total of all balances").locator("..")).toContainText("$0.00");
  await expect(page.getByRole("button", { name: "Archive 1100 Accounts receivable" })).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);

  await postEntry(u.email, [["1000", 11500], ["4000", -10000], ["2100", -1500]]);
  await page.reload();
  await expect(rows.filter({ hasText: "1000" })).toContainText("$115.00 debit");
  await expect(rows.filter({ hasText: "4000" })).toContainText("$100.00 credit");
  await expect(page.getByText("Total of all balances").locator("..")).toContainText("$0.00");

  // Add, rename and archive with the keyboard. The archived account stays in the list until it is hidden.
  await page.getByRole("button", { name: "New account" }).press("Enter");
  const create = page.getByRole("dialog", { name: "New account" });
  await field(create, "Code").fill("1000");
  await field(create, "Name").fill("Petty cash");
  await field(create, "Type").click();
  await page.getByRole("option", { name: "Asset" }).click();
  await create.getByRole("button", { name: "Save" }).click();
  await expect(toast(page, "Another account already has this code, maybe an archived one. Choose another code.")).toBeVisible();
  await field(create, "Code").fill("1020");
  await field(create, "Code").press("Enter");
  await expect(create).toBeHidden();
  await expect(rows).toHaveCount(14);
  await page.getByRole("button", { name: "Edit 1020 Petty cash" }).press("Enter");
  const rename = page.getByRole("dialog", { name: "Edit account" });
  await field(rename, "Name").fill("Office cash");
  await field(rename, "Name").press("Enter");
  await expect(rename).toBeHidden();
  await expect(rows.filter({ hasText: "1020" })).toContainText("Office cash");
  await page.getByRole("button", { name: "Archive 1020 Office cash" }).press("Enter");
  await page.getByRole("dialog", { name: "Archive Office cash?" }).getByRole("button", { name: "Archive" }).press("Enter");
  await expect(rows.filter({ hasText: "Office cash" })).toContainText("Archived");
  await page.getByLabel("Hide archived accounts").check();
  await expect(rows).toHaveCount(13);
  await expect(page.getByText("Total of all balances").locator("..")).toContainText("$0.00");

  // Journal: debit and credit columns, never a sign.
  await page.getByRole("link", { name: "Journal", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Journal", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "JE-2026-0001" })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.getByRole("link", { name: "JE-2026-0001" }).click();
  await expect(page.getByRole("heading", { name: "JE-2026-0001", level: 1 })).toBeVisible();
  const lines = page.getByRole("table", { name: "Lines" });
  await expect(lines.getByRole("columnheader")).toHaveText(["Account", "Debit", "Credit"]);
  await expect(lines.locator("tbody tr").nth(0).getByRole("cell").nth(1)).toHaveText("$115.00");
  await expect(lines.locator("tbody tr").nth(1).getByRole("cell").nth(2)).toHaveText("$100.00");
  await expect(lines).not.toContainText("-$");
  await expectNoSeriousA11yViolations(page);
});

async function useRupeesAndApril(page: Page) {
  await page.goto("/settings/organization");
  await page.getByRole("combobox", { name: "Base currency" }).click();
  await page.getByPlaceholder("Search…").fill("INR");
  await page.getByRole("option", { name: /^INR/ }).click();
  await page.getByRole("combobox", { name: /^Fiscal year starts/ }).click();
  await page.getByRole("option", { name: "April" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(toast(page, "Changes saved")).toBeVisible();
}
async function pickState(scope: Page | Locator, page: Page, name: string) {
  await scope.getByRole("combobox", { name: "State" }).click();
  await page.getByPlaceholder("Search…").fill(name);
  await page.getByRole("option", { name }).click();
  await expect(page.getByPlaceholder("Search…")).toHaveCount(0); // closed: the next list has the same placeholder
}

for (const [device, width] of [["desktop", 1280], ["phone", 375]] as const) {
  test(`an Indian company sets up and edits its books, ${device}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await signUpAndLogIn(page, `India-${device}`);
    await useRupeesAndApril(page);
    const noSidewaysScroll = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    await page.goto("/finance");
    await pickCountry(page, "India");
    const submit = page.getByRole("button", { name: "Set up books" });
    const gstin = field(page, "GSTIN");
    const einvoice = page.getByRole("combobox", { name: "Must your company issue e-invoices?" });
    await expect(page.getByText(/one GSTIN per organization/)).toBeVisible();
    await expect(einvoice).toHaveAccessibleDescription(/above ₹5 crore in any financial year since 2017-18.*banks, insurers and SEZ units/);
    await submit.click();
    for (const required of [field(page, "Legal name"), page.getByRole("combobox", { name: "State" }), field(page, "PIN code")]) {
      await expect(required).toHaveAccessibleDescription(/This field is required\./);
    }
    await expectNoSeriousA11yViolations(page);
    await noSidewaysScroll();

    // What the server refuses appears at its field.
    await field(page, "Legal name").fill("Example Traders Pvt Ltd");
    await field(page, "Street").fill("1 MG Road");
    await field(page, "City").fill("Bengaluru");
    await pickState(page, page, "KARNATAKA");
    await field(page, "PIN code").fill("56000");
    await submit.click();
    await expect(field(page, "PIN code")).toHaveAccessibleDescription("Enter the 6 digits of the PIN code.");
    await field(page, "PIN code").fill("560001");
    await submit.click();
    await expect(gstin).toHaveAccessibleDescription(/This field is required\./);
    await gstin.fill("27abcde1234f1z0"); // Maharashtra
    await expect(gstin).toHaveValue("27ABCDE1234F1Z0");
    await submit.click();
    await expect(einvoice).toHaveAccessibleDescription(/This field is required\./);
    await einvoice.click();
    await page.getByRole("option", { name: "No", exact: true }).click();
    await expect(gstin).toHaveAccessibleDescription(/the first two digits are the code of the State in your address/);
    await submit.click();
    await expect(gstin).toBeFocused();
    await gstin.fill("29ABCDE1234F1ZW");
    await field(page, "Phone (optional)").fill("080 1234 5678");
    await field(page, "Email (optional)").fill("billing@example.com");
    await submit.click();
    await expect(toast(page, "Your books are set up")).toBeVisible();

    for (const fact of ["KARNATAKA (29)", "29ABCDE1234F1ZW", "080 1234 5678", "billing@example.com", "INR", "April"]) {
      await expect(page.getByText(fact, { exact: true })).toBeVisible();
    }
    await expect(page.getByText("1 MG Road, Bengaluru, KARNATAKA, 560001, India")).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await noSidewaysScroll();

    // Editing: the country is fixed, and a company can say that it is not registered.
    const edit = page.getByRole("dialog", { name: "Edit books" });
    await page.getByRole("button", { name: "Edit books" }).click();
    await pickCountry(page, "Germany");
    await expect(edit.getByRole("combobox", { name: "Country" })).toHaveAccessibleDescription(/cannot be changed to or from India/);
    await expect(edit.getByRole("button", { name: "Save" })).toHaveCount(0);
    await pickCountry(page, "India");
    await expect(field(edit, "GSTIN")).toHaveValue("29ABCDE1234F1ZW");
    await expectNoSeriousA11yViolations(page);
    await edit.getByRole("combobox", { name: "GST registration" }).click();
    await page.getByRole("option", { name: "Not registered for GST" }).click();
    await expect(field(edit, "GSTIN")).toHaveCount(0);
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(edit).toBeHidden();
    await expect(page.getByText("Not registered for GST", { exact: true })).toBeVisible();

    await page.goto("/finance/accounts");
    const rows = page.getByRole("table", { name: "Accounts" }).locator("tbody tr");
    await expect(rows).toHaveCount(17);
    await expect(rows.filter({ hasText: "2110" })).toContainText("Output CGST");
    await expect(page.getByText("Total of all balances").locator("..")).toContainText("₹0.00");
    await page.goto("/settings/tax-rates");
    for (const rate of ["GST 5%", "GST 18%", "GST 40%", "Nil rated", "Exempt", "Export or SEZ under LUT"]) {
      await expect(page.getByRole("cell", { name: rate, exact: true })).toBeVisible();
    }
  });
}

test("the owner enters, corrects and removes an opening balance, and the accounts fit a phone", async ({ page }) => {
  await signUpAndLogIn(page, "Opening");
  await useRupeesAndApril(page);
  await page.goto("/finance");
  await pickCountry(page, "India");
  await field(page, "Legal name").fill("Example Traders Pvt Ltd");
  await field(page, "Street").fill("1 MG Road");
  await field(page, "City").fill("Bengaluru");
  await pickState(page, page, "KARNATAKA");
  await field(page, "PIN code").fill("560001");
  await page.getByRole("combobox", { name: "GST registration" }).click();
  await page.getByRole("option", { name: "Not registered for GST" }).click();
  await page.getByRole("button", { name: "Set up books" }).click();
  await expect(toast(page, "Your books are set up")).toBeVisible();

  await page.goto("/finance/accounts");
  const rows = page.getByRole("table", { name: "Accounts" }).locator("tbody tr");
  const total = page.getByText("Total of all balances").locator("..");
  const hint = page.getByRole("note").filter({ hasText: "Start with your opening balances" });
  await expect(page.getByRole("columnheader", { name: "Arabic name" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /opening balance of (1100|3900)/ })).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);
  // SHOT page-hint

  // The hint opens the form of the first bank or cash account.
  await hint.getByRole("button").click();
  const create = page.getByRole("dialog", { name: "Set opening balance" });
  await expect(create).toContainText("The other side goes to account 3900 Opening balance.");
  await create.getByRole("button", { name: "Save" }).click();
  await expect(field(create, "Amount in INR")).toHaveAccessibleDescription(/This field is required\./);
  await field(create, "Amount in INR").fill("1,50,000.50");
  await create.getByRole("button", { name: "Save" }).click();
  await expect(field(create, "Amount in INR")).toHaveAttribute("aria-invalid", "true");
  await field(create, "Date").fill("2099-01-01");
  await field(create, "Amount in INR").fill("150000.50");
  await create.getByRole("button", { name: "Save" }).click();
  await expect(field(create, "Date")).toHaveAccessibleDescription(/Choose today or an earlier date\./);
  await expectNoSeriousA11yViolations(page);
  // SHOT dialog
  await field(create, "Date").fill("2026-03-31");
  await create.getByRole("button", { name: "Save" }).click();
  await expect(toast(page, "Opening balance saved")).toBeVisible();
  await expect(create).toBeHidden();
  await expect(hint).toHaveCount(0);
  const first = rows.filter({ hasText: "1000" });
  await expect(first).toContainText("150,000.50 debit");
  await expect(rows.filter({ hasText: "3900" })).toContainText("150,000.50 credit");
  await expect(total).toContainText("₹0.00");

  // Two people correct it at once: the second one sees a text and the current values.
  const change = (p: Page) => p.getByRole("dialog", { name: "Change opening balance" });
  const openChange = (p: Page) => p.getByRole("button", { name: /^Change opening balance of 1000 / }).click();
  const other = await page.context().newPage();
  await other.goto("/finance/accounts");
  await openChange(other);
  await openChange(page);
  await expect(field(change(page), "Date")).toHaveValue("2026-03-31");
  await expect(field(change(page), "Amount in INR")).toHaveValue("150000.50");
  await field(change(page), "Amount in INR").fill("2500");
  await field(change(page), "What the amount means").click();
  await page.getByRole("option", { name: "Overdrawn" }).click();
  await change(page).getByRole("button", { name: "Save" }).click();
  await expect(change(page)).toBeHidden();
  await expect(first).toContainText("2,500.00 credit");
  await expect(total).toContainText("₹0.00");
  await field(change(other), "Amount in INR").fill("99");
  await change(other).getByRole("button", { name: "Save" }).click();
  await expect(toast(other, /Someone changed this opening balance in the meantime/)).toBeVisible();
  await expect(field(change(other), "Amount in INR")).toHaveValue("2500.00");
  await expect(field(change(other), "What the amount means")).toHaveText("Overdrawn");
  await other.close();

  // Narrow screens: the less important columns go, and neither page nor table scrolls sideways.
  for (const width of [680, 375]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.getByRole("columnheader", { name: "Type" })).toBeHidden();
    await expect(first).toContainText("2,500.00 credit");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(await page.getByRole("table", { name: "Accounts" }).evaluate((t) => t.closest("main")!.querySelectorAll("*").values().filter((e) => e.scrollWidth > e.clientWidth && getComputedStyle(e).overflowX === "auto").toArray().length)).toBe(0);
    await expectNoSeriousA11yViolations(page);
    // SHOT page
    await openChange(page);
    await expectNoSeriousA11yViolations(page);
    // SHOT dialog
    await page.keyboard.press("Escape");
    await expect(change(page)).toBeHidden();
  }

  await openChange(page);
  await field(change(page), "Amount in INR").fill("0");
  await change(page).getByRole("button", { name: "Save" }).click();
  await expect(toast(page, "Opening balance removed")).toBeVisible();
  await expect(hint).toBeVisible();
  // SHOT page-hint
  await expect(total).toContainText("₹0.00");
  await page.emulateMedia({ media: "print" });
  await expect(hint).toBeHidden();
  await expect(page.getByRole("button", { name: /opening balance of/ })).toHaveCount(0);
  await expect(page.getByRole("columnheader", { name: "Type" })).toBeVisible();
});

test("saving the books from an old page or with a half-typed date keeps the lock date", async ({ page }) => {
  await signUpAndLogIn(page, "Lock");
  await page.goto("/finance");
  await pickCountry(page, "Germany");
  await field(page, "Legal name").fill("Lock GmbH");
  await field(page, "Street").fill("Hauptstr. 1");
  await field(page, "City").fill("Berlin");
  await page.getByRole("button", { name: "Set up books" }).click();
  const open = (p: Page) => p.getByRole("button", { name: "Edit books" }).click();
  const dialog = (p: Page) => p.getByRole("dialog", { name: "Edit books" });
  const save = (p: Page) => dialog(p).getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: "Edit books" })).toBeVisible();

  const old = await page.context().newPage();
  await old.goto("/finance");
  await open(old); // loaded before the lock
  await open(page);
  await field(dialog(page), "Lock date").fill("2025-12-31");
  await save(page);
  await expect(dialog(page)).toBeHidden();

  await field(dialog(old), "Payment terms in days").fill("21");
  await save(old);
  await expect(dialog(old)).toBeHidden();
  await old.close();
  await page.reload();
  await expect(page.getByText("21 days", { exact: true })).toBeVisible();
  await expect(page.getByText("Dec 31, 2025", { exact: true })).toBeVisible();

  // The browser reports a half-typed date as empty.
  await open(page);
  await field(dialog(page), "Lock date").focus();
  await page.keyboard.press("Backspace");
  await save(page);
  await expect(field(dialog(page), "Lock date")).toHaveAccessibleDescription(/Check this value\./);
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.getByText("Dec 31, 2025", { exact: true })).toBeVisible();

  // Emptied on purpose, the lock is removed.
  await open(page);
  await field(dialog(page), "Lock date").fill("");
  await save(page);
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByText("Dec 31, 2025", { exact: true })).toHaveCount(0);
});

test("a member has no Finance entry in the menu and gets the 403 page", async ({ page, browser }) => {
  const owner = await signUpAndLogIn(page, "NoFinance");
  await expect(page.getByRole("button", { name: "Finance", exact: true })).toBeVisible();
  const { email } = await addMember(page, browser, "Mo Member");

  const context = await browser.newContext();
  const member = await context.newPage();
  await member.goto("/login");
  await member.getByLabel("Work email").fill(email);
  await member.getByLabel("Password").fill(PASSWORD);
  await clickAuth(member, "Log in");
  await expect(member.getByRole("heading", { name: "Home", level: 1 })).toBeVisible();
  // The member also has an organization of their own; there they are the owner.
  const shown = member.getByRole("button", { name: /^Organization: / });
  if (!(await shown.getAttribute("aria-label"))?.includes(owner.orgName)) {
    await shown.click();
    await member.getByRole("menuitemradio", { name: owner.orgName }).click();
  }
  await expect(member.getByRole("button", { name: `Organization: ${owner.orgName}` })).toBeVisible();
  await expect(member.getByRole("button", { name: "Sales", exact: true })).toBeVisible();
  await expect(member.getByRole("button", { name: "Finance", exact: true })).toHaveCount(0);
  for (const url of ["/finance/accounts", "/finance", "/finance/journal"]) {
    await member.goto(url);
    await expect(member.getByRole("heading", { name: "You do not have access to this page" })).toBeVisible();
  }
  await expectNoSeriousA11yViolations(member);
  await context.close();
});

test("a tax rate of 0 % keeps its category and exemption code when its name is edited", async ({ page }) => {
  await signUpAndLogIn(page, "TaxCode");
  await page.goto("/settings/tax-rates");
  await page.getByRole("button", { name: "New tax rate" }).click();
  const create = page.getByRole("dialog", { name: "New tax rate" });
  await field(create, "Name").fill("Export");
  await field(create, "Rate (%)").fill("15");
  await expect(create.getByLabel("Category")).toHaveCount(0);
  await field(create, "Rate (%)").fill("0");
  await create.getByLabel("Category").click();
  await page.getByRole("option", { name: "Zero-rated" }).click();
  await field(create, "Exemption code (optional)").fill("VATEX-SA-32");
  await expectNoSeriousA11yViolations(page);
  await create.getByRole("button", { name: "Save" }).click();
  await expect(create).toBeHidden();

  await page.getByRole("button", { name: "Edit Export" }).click();
  const edit = page.getByRole("dialog", { name: "Edit tax rate" });
  await expect(edit.getByLabel("Category")).toHaveText("Zero-rated");
  await expect(field(edit, "Exemption code (optional)")).toHaveValue("VATEX-SA-32");
  await field(edit, "Name").fill("Export of goods");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  await page.reload();
  const row = page.getByRole("row", { name: /Export of goods/ });
  await expect(row).toContainText("Zero-rated");
  await expect(row).toContainText("VATEX-SA-32");
  await expectNoSeriousA11yViolations(page);
});
