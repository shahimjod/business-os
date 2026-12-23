import { expect, type Page } from "@playwright/test";

/** Opens the command palette (retrying until the shell has hydrated) and types `query`. */
export async function openPalette(page: Page, query: string) {
  const search = page.getByRole("combobox", { name: "Search commands and records" });
  await expect(async () => {
    if (!(await search.isVisible())) await page.keyboard.press("Control+K");
    await expect(search).toBeFocused({ timeout: 1_000 });
  }).toPass();
  await search.fill(query);
}
