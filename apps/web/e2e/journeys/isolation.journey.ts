import { signUpAndLogIn } from "../helpers/auth";
import { expect, openCompany, test } from "./fixtures";

// Tenant isolation: a second organization (signed up through Mailpit, so no real email) cannot open a demo record.
test("isolation: another tenant cannot open a Northwind company by URL @local-only", async ({ page, browser, loginAs }, testInfo) => {
  await loginAs("owner");
  await page.goto("/directory/companies");
  await openCompany(page, "Acme Logistics");
  const recordUrl = page.url();

  const other = await browser.newContext();
  const outsider = await other.newPage();
  await signUpAndLogIn(outsider, "Outsider");
  const res = await outsider.goto(recordUrl);
  await expect(outsider.getByRole("heading", { name: "Not found" })).toBeVisible();
  await outsider.screenshot({ path: testInfo.outputPath("outsider.png"), fullPage: true });
  await expect(outsider.getByRole("heading", { name: "Not found" })).toBeVisible();
  await expect(outsider.getByText("Acme Logistics")).toHaveCount(0); // the data must never leak
  // HTTP status is 200 (soft 404: the streamed shell is sent before notFound()); see qa/bugs/BUG-004.md.
  testInfo.annotations.push({ type: "status", description: String(res?.status()) });
  await other.close();
});
