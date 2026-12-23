import { expect, openCompany, test } from "./fixtures";

// Discovered by the orbit-qa agent 2026-12-21: a viewer can read the directory but gets no create or bulk actions.
test("roles: viewer reads companies without create or archive actions @local-only", async ({ page, loginAs }) => {
  await loginAs("viewer");
  await page.goto("/directory/companies");
  const table = page.getByRole("table", { name: "Companies" });
  await expect(table.getByRole("link", { name: "Acme Logistics" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New company" })).toHaveCount(0);

  await table.getByRole("checkbox", { name: "Select Acme Logistics" }).check();
  await expect(page.getByRole("region", { name: "1 selected" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Archive" })).toHaveCount(0);

  await openCompany(page, "Acme Logistics");
  await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archive" })).toHaveCount(0);
});
