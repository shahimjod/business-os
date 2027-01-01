import type { Page } from "@playwright/test";

/** Opens a module of the sidebar if it is closed, then clicks one of its pages. */
export async function goTo(page: Page, module: "Directory" | "CRM" | "Finance" | "Settings", link: string) {
  const nav = page.getByRole("navigation", { name: "Main" });
  const button = nav.getByRole("button", { name: module, exact: true });
  if ((await button.getAttribute("aria-expanded")) === "false") await button.click();
  await nav.getByRole("link", { name: link, exact: true }).click();
}
