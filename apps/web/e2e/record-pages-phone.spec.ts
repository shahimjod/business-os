import { expect, test, type Page } from "@playwright/test";
import { fillSignup, signUpAndLogIn, uniqueStamp, verifyAndLogIn } from "./helpers/auth";

// A member name without a place to wrap must not make a record page scroll sideways on a phone.
const NAME = "Wolfeschlegelsteinhausenbergerdorffvoralternwarengewissenhaft";

async function create(page: Page, url: string, button: string, fields: Record<string, string>, save: RegExp) {
  await page.goto(url);
  await page.getByRole("button", { name: button }).click();
  const dialog = page.getByRole("dialog", { name: button });
  for (const [label, value] of Object.entries(fields)) await dialog.getByRole("textbox", { name: label, exact: true }).fill(value);
  await dialog.getByRole("button", { name: save }).click();
}

test("record pages at 375 px do not scroll sideways for a long member name", async ({ page }) => {
  const stamp = uniqueStamp();
  const user = { name: NAME, email: `e2e-phone-${stamp}@example.com`, orgName: `Phone Org ${stamp}` };
  await page.goto("/signup");
  await fillSignup(page, user);
  await verifyAndLogIn(page, user.email);
  await expect(page).toHaveURL(/\/$/);

  const urls: string[] = [];
  await create(page, "/directory/companies", "New company", { Name: "Globex" }, /^(Save|Create)/);
  await page.getByRole("link", { name: "Globex", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Globex", level: 1 })).toBeVisible();
  urls.push(page.url());
  await create(page, "/directory/people", "New person", { "First name": "Ada", "Last name": "Lovelace" }, /^Create/);
  await page.getByRole("link", { name: "Ada Lovelace" }).first().click();
  await expect(page.getByRole("heading", { name: "Ada Lovelace", level: 1 })).toBeVisible();
  urls.push(page.url());
  await page.goto("/crm/deals?new=1");
  const deal = page.getByRole("dialog", { name: "New deal" });
  await deal.getByRole("textbox", { name: "Name", exact: true }).fill("Renewal");
  await deal.getByRole("button", { name: "Create deal", exact: true }).click();
  await expect(page).toHaveURL(/\/crm\/deals\/[0-9a-f-]{36}$/);
  urls.push(page.url());

  // A task and a note put the name in the task row, the note and the activity list too.
  for (const url of urls) {
    await page.goto(url);
    await page.getByRole("button", { name: "New task", exact: true }).click();
    const task = page.getByRole("dialog", { name: "New task" });
    await task.getByLabel("Title", { exact: true }).fill("Call");
    await task.getByRole("button", { name: "Save", exact: true }).click();
    await expect(task).toBeHidden();
    await page.getByLabel("Note", { exact: true }).fill("Called");
    await page.getByRole("button", { name: "Add note", exact: true }).click();
    await expect(page.getByRole("list", { name: "Notes", exact: true }).getByText("Called", { exact: true })).toBeVisible();
  }

  await page.setViewportSize({ width: 375, height: 800 });
  for (const url of urls) {
    await page.goto(url);
    await expect(page.getByRole("list", { name: /^(Activity history|Deal activity)$/ })).toBeVisible();
    await expect(page.getByRole("main").getByText(NAME).first()).toBeVisible();
    // How far the page, or its main column, can be scrolled sideways, and names cut off at the edge.
    const overflow = await page.evaluate((name) => {
      const scroll = [document.documentElement, document.querySelector("main")!].map((e) => e.scrollWidth - e.clientWidth);
      const cut = [...document.querySelectorAll("main *")].filter((e) => e.childElementCount === 0 && e.textContent?.includes(name) && (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== "visible" || e.getBoundingClientRect().right > innerWidth));
      return { scroll: Math.max(...scroll), cut: cut.map((e) => e.outerHTML.slice(0, 120)) };
    }, NAME);
    expect(overflow, url).toEqual({ scroll: 0, cut: [] });
  }
});

test("the breadcrumb label never breaks inside the word, however long the record's name", async ({ page }) => {
  await signUpAndLogIn(page, "Crumbs");
  for (const name of ["Unbroken".repeat(25), "Several words ".repeat(14).trim()]) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await create(page, "/directory/companies", "New company", { Name: name }, /^(Save|Create)/);
    await page.getByRole("link", { name, exact: true }).click();
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    for (const width of [1280, 375]) {
      await page.setViewportSize({ width, height: 800 });
      const label = page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Companies" });
      // One box per line of an inline link.
      expect(await label.evaluate((e) => e.getClientRects().length), `${width}px`).toBe(1);
      expect(await page.evaluate(() => Math.max(...[document.documentElement, document.querySelector("main")!].map((e) => e.scrollWidth - e.clientWidth))), `${width}px`).toBe(0);
    }
  }
});
