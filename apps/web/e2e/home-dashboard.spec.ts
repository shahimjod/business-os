import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";

test("Home with a deal: totals, chart types, View menu, remembered after a reload; desktop and 375px, light and dark", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.setViewportSize({ width: 1280, height: 900 });
  await signUpAndLogIn(page, "HomeCharts");
  errors.length = 0; // the sign-up limit may answer 429 first; the helper waits and tries again
  await page.goto("/crm/deals?new=1");
  const dialog = page.getByRole("dialog", { name: "New deal" });
  await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("Office fit-out");
  await dialog.getByLabel("Amount", { exact: true }).fill("125000");
  await dialog.getByRole("button", { name: /^(Save|Create)/ }).click();
  await expect(page).toHaveURL(/\/crm\/deals\/[0-9a-f-]{36}$/); // the new deal opens

  await page.goto("/");
  await expect(page.getByText(/^1 deal in /)).toBeVisible();
  // Screen readers get the amount at once, not the counting.
  await expect(page.getByText(/1,?25,?000/).first()).toBeAttached();

  const stages = page.getByRole("region", { name: "Open deals by stage" });
  await expect(stages.locator("svg.recharts-surface")).toBeVisible();
  await expect(stages.getByRole("table")).toBeAttached(); // the text version is always there
  const type = stages.getByRole("button", { name: /change the chart type of Open deals by stage$/ });
  const pick = async (item: string) => {
    await expect(page.locator("[role=menu]")).toHaveCount(0);
    await type.click();
    await page.getByRole("menuitemradio", { name: item, exact: true }).click();
  };
  await pick("Value");
  await expect(stages.getByText(/1,?25,?000/).first()).toBeAttached();
  await pick("Funnel");
  await expect(type).toHaveText("Funnel");
  await expect(stages.locator("svg.recharts-surface")).toHaveCount(0);
  // Keyboard: open, move, choose; focus returns to the button.
  await type.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("End");
  await page.keyboard.press("Escape");
  await expect(type).toBeFocused();
  await pick("Table");
  await expect(stages.getByRole("columnheader", { name: "Stage" })).toBeVisible();

  // Any combination of charts, also none; the menu stays open for several.
  const view = page.getByRole("button", { name: /^View: / });
  await view.click();
  await page.getByRole("menuitemcheckbox", { name: "Open deals by owner" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Won and lost" }).click();
  await expectNoSeriousA11yViolations(page);
  await page.keyboard.press("Escape");
  const owners = page.getByRole("region", { name: "Open deals by owner" });
  await expect(owners).toContainText("HomeCharts User");
  await expect(page.getByRole("region", { name: "Won and lost" })).toHaveCount(0);

  await page.reload();
  await expect(owners).toBeVisible();
  await expect(type).toHaveText("Table");
  await expect(page.getByRole("region", { name: "Won and lost" })).toHaveCount(0);

  await pick("Ring");
  for (const theme of ["light", "dark"]) {
    for (const width of [1280, 375]) {
      await page.setViewportSize({ width, height: 850 });
      await page.evaluate((t) => localStorage.setItem("orbit-theme", t), theme);
      await page.reload();
      await expect(stages.locator("svg.recharts-surface")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${theme} ${width}`).toBeLessThanOrEqual(width);
      await expectNoSeriousA11yViolations(page);
    }
  }
  for (const b of await page.getByRole("main").getByRole("button").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await view.click();
  for (const name of ["Won deals by month", "Open deals by stage", "Open deals by owner"]) await page.getByRole("menuitemcheckbox", { name }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByText("No charts chosen")).toBeVisible();
  expect(errors.filter((m) => !/favicon/.test(m))).toEqual([]);
});
