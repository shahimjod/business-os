import { existsSync } from "node:fs";
import { expect, test } from "./fixtures";

// Visual regression with Playwright's built-in screenshot diff. Baselines are per platform (fonts differ), stored in
// __screenshots__/. First local run writes the baseline and fails once; re-run to pass. Update: --update-snapshots.
// shortcut: CI skips until a linux baseline is committed (generate it from the CI artifact or a linux machine).
test("visual: login page", async ({ page }, testInfo) => {
  test.skip(!!process.env.CI && !existsSync(testInfo.snapshotPath("login.png")), "no baseline for this platform yet");
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Log in to Orbit" })).toBeVisible();
  await expect(page).toHaveScreenshot("login.png", { fullPage: true });
});
