import { expect, type Page } from "@playwright/test";

/** Opens the command palette (retrying until the shell has hydrated) and types `query`. */
export async function openPalette(page: Page, query: string) {
  const search = page.getByRole("combobox", { name: "Search commands and records" });
  // A palette that is still animating out looks open and focused, then goes away.
  await expect(page.locator("[role=dialog][data-state=closed]")).toHaveCount(0);
  await expect(async () => {
    if (!(await search.isVisible())) await page.keyboard.press("Control+K");
    await expect(search).toBeFocused({ timeout: 1_000 });
  }).toPass();
  await search.fill(query);
}
