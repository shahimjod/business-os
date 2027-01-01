import { expect, openCompany, test } from "./fixtures";
import { goTo } from "../helpers/nav";

// Known-bug checks: each asserts the CORRECT behaviour, so it fails while the bug is open (marked test.fail()).
// When a fix lands, Playwright reports "expected to fail but passed": remove test.fail() and close the bug file.
// Tagged @known-bug: never run in CI (they report, they do not block). Evidence: screenshot attached on every run.

test("BUG-001 Deals nav link opens a page, not a 404 @known-bug", async ({ page, loginAs }, testInfo) => {
  test.fail(true, "qa/bugs/BUG-001.md: nav item shipped (#62) before the board route");
  await loginAs("owner");
  await goTo(page, "Sales", "Deals board");
  await expect(page).toHaveURL(/\/crm\/deals/);
  await page.screenshot({ path: testInfo.outputPath("screenshot.png") });
  await expect(page.getByText("This page could not be found.")).toHaveCount(0);
});

test("BUG-002 record timeline shows field labels, not internal keys @known-bug", async ({ page, loginAs }, testInfo) => {
  test.fail(true, "qa/bugs/BUG-002.md");
  await loginAs("owner");
  await page.goto("/directory/companies");
  await openCompany(page, "Acme Logistics");
  const created = page.getByText(/^Changed: .*Name/).last();
  await expect(created).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("screenshot.png") });
  await expect(created).not.toHaveText(/archivedAt|createdAt/);
});

test("BUG-003 Home activity feed shows readable actions, not event keys @known-bug", async ({ page, loginAs }, testInfo) => {
  test.fail(true, "qa/bugs/BUG-003.md");
  await loginAs("owner");
  await expect(page.getByText("Recent activity")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("screenshot.png") });
  await expect(page.getByText(/made a change \([a-z]+\.[a-z]+\)/)).toHaveCount(0);
});
