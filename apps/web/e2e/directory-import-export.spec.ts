import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";
import { goTo } from "./helpers/nav";

async function addCompany(page: Page, name: string, domain: string) {
  await page.getByRole("button", { name: "New company" }).click();
  const dialog = page.getByRole("dialog", { name: "New company" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Domain").fill(domain);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
}

/** Uploads on the import page. The input is disabled until the page can react to it. */
async function upload(page: Page, csv: string) {
  const input = page.getByLabel("CSV file");
  await expect(input).toBeEnabled();
  await input.setInputFiles({ name: "import.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByRole("heading", { name: "Match columns" })).toBeVisible();
}

/** The number under a preview figure. */
const figure = (page: Page, label: string) => page.locator("dt", { hasText: label }).locator("+ dd");

test("import companies: map, preview, import, list, a11y", async ({ page }) => {
  await signUpAndLogIn(page, "ImportCompanies");
  await page.goto("/directory/companies");
  await addCompany(page, "Existing", "existing.example.com");

  await page.getByRole("link", { name: "Import", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Import companies", level: 1 })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await upload(
    page,
    "Company,Domain\nAcme,acme.example.com\nDup,existing.example.com\n,nobody.example.com\n=Evil,evil.example.com\nTwin,\ntwin,\n",
  );
  await expect(page.getByRole("combobox", { name: "Import Company as" })).toHaveText("Name");
  await expectNoSeriousA11yViolations(page);

  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(figure(page, "Ready to import")).toHaveText("4");
  await expect(figure(page, "Already in Orbit (skipped)")).toHaveText("1");
  await expect(figure(page, "Rows with errors")).toHaveText("1");
  await expectNoSeriousA11yViolations(page);

  await expect(page.getByText("2 rows in this file have no domain and share a name")).toContainText("Row numbers in your file: 6, 7");

  await page.getByRole("button", { name: "Import 4 rows" }).click();
  await expect(page.getByRole("heading", { name: "Import finished" })).toBeVisible();
  await expect(page.getByText("4 records created")).toBeVisible();
  await expect(page.getByText("1 already existed (skipped)")).toBeVisible();
  // The header is line 1, so the row without a name is line 4.
  await expect(page.getByText("Row number in your file: 4")).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await page.getByRole("link", { name: "Back to list" }).click();
  const table = page.getByRole("table", { name: "Companies" });
  await expect(table.getByRole("link", { name: "Acme" })).toBeVisible();
  await expect(table.getByRole("link", { name: "=Evil" })).toBeVisible();

  // Next keeps the left page alive: a second import must start empty, not on the old result.
  await page.getByRole("link", { name: "Import", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Upload a file" })).toBeVisible();
  await expect(page.getByLabel("CSV file")).toBeEnabled();
});

test("export companies guards formulas", async ({ page }) => {
  await signUpAndLogIn(page, "ExportCompanies");
  await page.goto("/directory/companies");
  await addCompany(page, "=Evil", "evil.example.com");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Export" }).click(),
  ]);
  const content = await readFile(await download.path(), "utf8");
  expect(content.startsWith("\uFEFF")).toBe(true);
  const [header, ...rows] = content.slice(1).split(/\r?\n/);
  expect(header).toMatch(/^Name,Domain,/);
  expect(rows.filter((row) => row.startsWith(`"'=Evil",`))).toHaveLength(1); // an escaped cell is also quoted
});

test("import people links company by domain", async ({ page }) => {
  await signUpAndLogIn(page, "ImportPeople");
  await page.goto("/directory/companies");
  await addCompany(page, "Acme", "acme.example.com");

  await page.goto("/directory/people");
  await page.getByRole("link", { name: "Import", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Import people", level: 1 })).toBeVisible();
  await upload(
    page,
    "First name,Email,Company domain\nAnn,ann@acme.example.com,acme.example.com\nBob,bob@x.example.com,unknown.example.com\n",
  );
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Import 2 rows" }).click();
  await expect(page.getByText("2 records created")).toBeVisible();
  await expect(page.getByText("1 person not linked: no single matching company")).toBeVisible();

  await page.getByRole("link", { name: "Back to list" }).click();
  await page.getByRole("table", { name: "People" }).getByRole("link", { name: "Ann" }).click();
  await expect(page.getByRole("heading", { name: "Ann", level: 1 })).toBeVisible();
  // The record shows its company twice (header and details).
  await expect(page.getByRole("link", { name: "Acme" }).first()).toBeVisible();
});

test("import cleans a normal spreadsheet: country name, full name, a bad optional value, a sample file", async ({ page }) => {
  await signUpAndLogIn(page, "ImportClean");
  await page.goto("/directory/import/companies");
  await upload(page, "Company,Country,Website,Notes\nDelta,India,not a website,hello\n");
  await expect(page.getByText("3 mapped, 1 not mapped")).toBeVisible();
  await expect(page.getByText("Notes (example: hello)")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(figure(page, "Ready to import")).toHaveText("1");
  await expect(figure(page, "Rows with a value left out")).toHaveText("1");
  await expect(figure(page, "Rows with errors")).toHaveText("0");
  await expect(page.getByRole("table", { name: "Values left out" })).toContainText("not a website");
  await expectNoSeriousA11yViolations(page);
  await page.getByRole("button", { name: "Import 1 row" }).click();
  await expect(page.getByText("1 record created")).toBeVisible();

  await page.goto("/directory/import/people");
  await expect(page.getByLabel("CSV file")).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download sample file" }).click()]);
  expect(download.suggestedFilename()).toBe("sample-people.csv");
  await upload(page, await readFile(await download.path(), "utf8"));
  await expect(page.getByText("7 mapped, 0 not mapped")).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();

  await upload(page, "Name,Title\n\"Lee, Ann\",Buyer\n");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Import 1 row" }).click();
  await expect(page.getByText("1 record created")).toBeVisible();
  await page.getByRole("link", { name: "Back to list" }).click();
  // The list shows the last name first.
  await expect(page.getByRole("table", { name: "People" }).getByRole("link", { name: "Lee, Ann" })).toBeVisible();
});

test("a file of companies opened under People leads to the companies import", async ({ page }) => {
  await signUpAndLogIn(page, "ImportKind");
  await page.goto("/directory/import/people");
  const file = "name,domain,website,phone,industry,city,country\nDelta,delta.example,,,IT,Pune,India\n";
  await upload(page, file);
  await expect(page.getByText("This looks like a list of companies.")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.getByRole("link", { name: "Open companies import" }).click();
  await expect(page.getByRole("heading", { name: "Import companies", level: 1 })).toBeVisible();
  await upload(page, file);
  await expect(page.getByText("7 mapped, 0 not mapped")).toBeVisible();
  await expect(page.getByText("This looks like").filter({ visible: true })).toHaveCount(0); // the People page stays in the DOM, hidden
});

test("list headers stay reachable at 375px", async ({ page }) => {
  await signUpAndLogIn(page, "Narrow");
  await page.goto("/directory/companies");
  await addCompany(page, "A company with a rather long name Ltd", "a-rather-long-domain.example.com");

  await page.setViewportSize({ width: 375, height: 800 });
  for (const [path, button] of [["companies", "New company"], ["people", "New person"]] as const) {
    await page.goto(`/directory/${path}`);
    await expect(page.getByRole("button", { name: button })).toBeInViewport({ ratio: 1 });
    // The table may scroll inside its own box; the page's content area may not.
    expect(await page.locator("main").evaluate((main) => main.scrollWidth - main.clientWidth)).toBe(0);
  }
});

test("a cut export says the file holds only the first rows", async ({ page }) => {
  await signUpAndLogIn(page, "ExportCut");
  await page.goto("/directory/companies");
  // 10,001 rows are covered by the integration test; here only the notice is under test.
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/directory/companies/export*", async (route) => {
    await held;
    await route.fulfill({
      body: "Name\r\nAcme",
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="companies.csv"',
        "x-orbit-export-truncated": "1",
      },
    });
  });

  const exportLink = page.getByRole("link", { name: "Export" });
  const downloading = page.waitForEvent("download");
  await exportLink.click();
  await expect(exportLink).toHaveAttribute("aria-busy", "true");
  answer();
  const download = await downloading;
  await expect(exportLink).not.toHaveAttribute("aria-busy", "true");

  expect(download.suggestedFilename()).toBe("companies.csv");
  await expect(page.getByText("The file has only the first 10,000 rows.").first()).toBeVisible();
});

test("export after the session expired goes to the login page, not to a file", async ({ page }) => {
  await signUpAndLogIn(page, "ExportExpired");
  await page.goto("/directory/companies");
  await page.context().clearCookies();
  const downloads: string[] = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));

  await page.getByRole("link", { name: "Export" }).click();

  await expect(page).toHaveURL(/\/login\?next=%2Fdirectory%2Fcompanies$/);
  expect(downloads).toEqual([]);
});

test("leaving the import page keeps the close warning while the import runs", async ({ page }) => {
  await signUpAndLogIn(page, "ImportLeave");
  await page.goto("/directory/import/companies");
  await upload(page, "Name\r\nAcme\r\n");
  await page.getByRole("button", { name: "Next", exact: true }).click();

  // Holds the server action until the checks are done.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/directory/import/companies", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.fallback();
  });
  await page.getByRole("button", { name: "Import 1 row" }).click();

  const warns = () => page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
  expect(await warns()).toBe(true);
  await page.getByRole("link", { name: "Home" }).first().click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  expect(await warns()).toBe(true);

  // A wizard that did not start the import (as after Next drops the left page) says that one is running.
  await goTo(page, "Sales", "Companies");
  await expect(page).toHaveURL(/\/directory\/companies/);
  await page.getByRole("link", { name: "People" }).first().click();
  await expect(page.getByRole("button", { name: "New person" })).toBeVisible();
  await page.getByRole("link", { name: "Import", exact: true }).click();
  const notice = page.getByText("An import is still running in this tab.");
  await expect(notice).toBeVisible();

  release();
  await expect(notice).toBeHidden();
  await expect.poll(warns).toBe(false);
});

test("the 21st export in an hour is refused and says when to try again", async ({ page }) => {
  await signUpAndLogIn(page, "ExportLimit");
  await page.goto("/directory/companies");
  const href = (await page.getByRole("link", { name: "Export" }).getAttribute("href"))!;
  for (let i = 0; i < 20; i++) expect((await page.request.get(href)).status()).toBe(200);
  const downloads: string[] = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));

  await page.getByRole("link", { name: "Export" }).click();

  await expect(page.getByText(/You can export 20 times per hour\. Try again in (59|60) minutes\./).first()).toBeVisible();
  expect(downloads).toEqual([]);
  await expectNoSeriousA11yViolations(page);
});
