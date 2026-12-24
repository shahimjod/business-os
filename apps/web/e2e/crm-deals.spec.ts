import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";

const STAGES = ["Lead", "Qualified", "Proposal", "Negotiation", "Won", "Lost"];

test("deals: create, move by drag and by keyboard, won, a11y", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 }); // six 288px columns, so no drop target is off-screen
  await signUpAndLogIn(page, "Deals");
  const column = (name: string) => page.getByRole("region", { name, exact: true });

  // 1. Board: six default stages.
  await page.goto("/crm/deals/board");
  for (const s of STAGES) await expect(page.getByRole("heading", { name: s, level: 2, exact: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // 2. New deal opens the dialog on /crm/deals?new=1 and lands on the record.
  await page.getByRole("link", { name: "New deal", exact: true }).click();
  await expect(page).toHaveURL(/\/crm\/deals\?new=1/);
  const dialog = page.getByRole("dialog", { name: "New deal" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Name", { exact: true }).fill("Acme renewal");
  await dialog.getByLabel("Amount", { exact: true }).fill("12,500");
  await dialog.getByRole("button", { name: "Create deal", exact: true }).click();
  await expect(page).toHaveURL(/\/crm\/deals\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Acme renewal", level: 1 })).toBeVisible();
  await expect(page.getByRole("main").getByText("$12,500.00").first()).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // 3. The card sits in Lead; the header shows the count and the total.
  await page.goto("/crm/deals/board");
  const card = page.getByRole("article").filter({ hasText: "Acme renewal" });
  await expect(column("Lead").getByRole("article").filter({ hasText: "Acme renewal" })).toBeVisible();
  await expect(column("Lead")).toContainText("1 deal");
  await expect(column("Lead")).toContainText("$12,500.00");

  // 4. Drag to Qualified.
  // shortcut: native HTML5 DnD under dragTo can be flaky; if it is in CI, mark only this step test.fixme and keep the keyboard step.
  await card.dragTo(column("Qualified"));
  await expect(column("Qualified").getByRole("article").filter({ hasText: "Acme renewal" })).toBeVisible();
  await expect(page.getByText("Acme renewal moved to Qualified", { exact: true })).toBeAttached();

  // 5. Keyboard: Move to menu, arrow to Won, Enter. Persists across reload.
  const trigger = page.getByRole("button", { name: "Move to… Acme renewal", exact: true });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const won = page.getByRole("menuitem", { name: "Won", exact: true });
  await expect(won).toBeVisible();
  for (let i = 0; i < STAGES.length; i++) {
    if (await won.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("ArrowDown");
  }
  await expect(won).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(column("Won").getByRole("article").filter({ hasText: "Acme renewal" })).toBeVisible();
  await page.reload();
  await expect(column("Won").getByRole("article").filter({ hasText: "Acme renewal" })).toBeVisible();

  // 6. The won deal is in the filtered list.
  await page.goto("/crm/deals?status=won");
  await expect(page.getByRole("table").getByRole("link", { name: "Acme renewal", exact: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // Hydration guard: list and board must render without server/client mismatches.
  const hydration: string[] = [];
  page.on("pageerror", (e) => hydration.push(e.message));
  page.on("console", (m) => m.type() === "error" && hydration.push(m.text()));
  for (const url of ["/crm/deals", "/crm/deals/board"]) {
    await page.goto(url);
    await page.waitForLoadState("networkidle");
  }
  expect(hydration.filter((m) => /hydrat/i.test(m))).toEqual([]);

  // 7. Home: no open deals remain.
  await page.goto("/");
  const cell = page
    .getByRole("group", { name: "Key figures" })
    .locator("dl > div")
    .filter({ has: page.getByRole("term").filter({ hasText: "Open deals" }) });
  await expect(cell.locator("dd").first()).toHaveText("0");
});
