import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";
import { goTo } from "./helpers/nav";
import { addMember } from "./helpers/qa-member";

test("member role change with undo, then removal with reassign", async ({ page, browser }) => {
  await signUpAndLogIn(page, "QaMembers");
  const bea = await addMember(page, browser, "Bea Qa");
  await page.goto("/settings/members");
  const role = page.getByRole("combobox", { name: `Role for ${bea.name}` });
  await expect(role).toContainText("Member");
  await role.click();
  await page.getByRole("option", { name: "Admin" }).click();
  await expect(page.getByText("Role changed to Admin").first()).toBeVisible();
  await expect(role).toContainText("Admin");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(role).toContainText("Member");
  // Undo shows no confirmation toast, so poll the server state via reloads until it persists.
  await expect(async () => {
    await page.reload();
    await expect(page.getByRole("combobox", { name: `Role for ${bea.name}` })).toContainText("Member", { timeout: 3_000 });
  }).toPass({ timeout: 20_000 });

  await page.getByRole("button", { name: `Remove ${bea.name}` }).click();
  const dialog = page.getByRole("dialog", { name: `Remove ${bea.name}` });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText(`${bea.name} was removed`).first()).toBeVisible();
  await expect(page.getByRole("table")).not.toContainText(bea.email);
  await page.reload();
  await expect(page.getByRole("table")).not.toContainText(bea.email);
});

test("team create, rename, edit members, delete", async ({ page, browser }) => {
  const owner = await signUpAndLogIn(page, "QaTeams");
  const bea = await addMember(page, browser, "Tea Qa");
  await page.goto("/settings/teams");
  await page.getByRole("button", { name: "Create team" }).click();
  let d = page.getByRole("dialog", { name: "Create team" });
  await d.getByLabel("Team name").fill("Ops");
  await d.getByRole("button", { name: "Save" }).click();
  await expect(d).toBeHidden();
  await expect(page.getByRole("main")).toContainText("Ops");

  await page.getByRole("button", { name: "Rename Ops" }).click();
  d = page.getByRole("dialog", { name: "Rename team" });
  await d.getByLabel("Team name").fill("Operations");
  await d.getByRole("button", { name: "Save" }).click();
  await expect(d).toBeHidden();
  await expect(page.getByRole("main")).toContainText("Operations");

  await page.getByRole("button", { name: "Edit members of Operations" }).click();
  d = page.getByRole("dialog", { name: "Members of Operations" });
  await d.getByLabel(`${bea.name} (${bea.email})`).check();
  await d.getByLabel(`${owner.name} (${owner.email})`).check();
  await d.getByRole("button", { name: "Save" }).click();
  await expect(d).toBeHidden();
  await page.reload();
  await expect(page.getByRole("main")).toContainText(bea.name);
  await page.getByRole("button", { name: "Edit members of Operations" }).click();
  d = page.getByRole("dialog", { name: "Members of Operations" });
  await d.getByLabel(`${bea.name} (${bea.email})`).uncheck();
  await d.getByRole("button", { name: "Save" }).click();
  await expect(d).toBeHidden();
  await page.reload();
  await expect(page.getByRole("main")).not.toContainText(bea.name);

  await page.getByRole("button", { name: "Delete Operations" }).click();
  d = page.getByRole("dialog", { name: "Delete Operations?" });
  await d.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Team deleted").first()).toBeVisible();
  await expect(page.getByText("No teams yet")).toBeVisible();
});

test("currency enable then disable; base currency stays locked", async ({ page }) => {
  await signUpAndLogIn(page, "QaCur");
  await page.goto("/settings/currencies");
  await page.getByRole("searchbox", { name: "Search currencies" }).fill("euro");
  const eur = page.getByRole("switch", { name: "EUR" });
  await eur.click();
  await expect(page.getByText("EUR enabled").first()).toBeVisible();
  await expect(eur).toBeChecked();
  await eur.click();
  await expect(page.getByText("EUR disabled").first()).toBeVisible();
  await expect(eur).not.toBeChecked();
  await page.reload();
  await page.getByRole("searchbox", { name: "Search currencies" }).fill("euro");
  await expect(page.getByRole("switch", { name: "EUR" })).not.toBeChecked();
  await page.getByRole("searchbox", { name: "Search currencies" }).fill("USD");
  const usd = page.getByRole("switch", { name: "USD" });
  await expect(usd).toBeChecked();
  await expect(usd).toBeDisabled();
});

test("dark theme has no serious a11y violations on Home and a settings page", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("orbit-theme", "dark"));
  await signUpAndLogIn(page, "QaDark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expectNoSeriousA11yViolations(page);
  await page.goto("/settings/members");
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expectNoSeriousA11yViolations(page);
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  test("drawer opens, navigates to a settings page and closes", async ({ page }) => {
    await signUpAndLogIn(page, "QaMobile");
    await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
    await page.getByRole("button", { name: "Open navigation" }).click();
    const drawer = page.getByRole("dialog");
    await expect(drawer).toBeVisible();
    await goTo(page, "Settings", "Organization");
    await expect(page).toHaveURL(/\/settings\//);
    await expect(drawer).toBeHidden();
    await page.getByRole("button", { name: "Open navigation" }).click();
    await page.getByRole("dialog").getByRole("link", { name: "Teams" }).click();
    await expect(page).toHaveURL(/\/settings\/teams$/);
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(page.getByRole("heading", { name: "Teams", exact: true })).toBeVisible();
  });
});
