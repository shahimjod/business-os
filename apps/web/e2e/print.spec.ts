import { expect, test } from "@playwright/test";
import { signUpAndLogIn } from "./helpers/auth";

test("paper shows the list and the record, black on white, without menu, top bar and controls", async ({ page }) => {
  await signUpAndLogIn(page, "Print");
  await page.evaluate(() => localStorage.setItem("orbit-theme", "dark"));
  await page.goto("/directory/companies?new=1");
  const dialog = page.getByRole("dialog", { name: "New company" });
  await dialog.getByLabel("Name").fill("Dock Ltd");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  // The button opens the browser's own print dialog.
  await page.evaluate(() => void (window.print = () => void (document.title = "printed")));
  await page.getByRole("button", { name: "Print", exact: true }).click();
  expect(await page.title()).toBe("printed");

  const paper = async (title: string) => {
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
    await expect(page.getByRole("banner")).toBeHidden();
    await expect(page.getByRole("button", { name: "Print", exact: true })).toBeHidden();
    const colors = await page.evaluate(() => {
      const shell = getComputedStyle(document.querySelector("#main")!.parentElement!.parentElement!);
      return [shell.backgroundColor, shell.color, getComputedStyle(document.querySelector("#main")!).overflowY];
    });
    expect(colors).toEqual(["rgb(255, 255, 255)", "rgb(0, 0, 0)", "visible"]);
  };
  const actions = page.getByRole("link", { name: /^(Import|Export|Find duplicates)/ });
  await expect(actions.first()).toBeVisible();
  await paper("Companies");
  await expect(actions).toHaveCount(0);
  const table = page.getByRole("table", { name: "Companies" });
  await expect(table.getByRole("link", { name: "Dock Ltd" })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: "Name" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Filters" })).toBeHidden();
  await expect(page.getByRole("link", { name: "People" })).toHaveCount(0);

  await page.emulateMedia({ media: "screen" });
  await table.getByRole("link", { name: "Dock Ltd" }).click();
  await expect(page.getByRole("heading", { name: "Dock Ltd", level: 1 })).toBeVisible();
  await paper("Dock Ltd");

  // The titles in the calendar are buttons (they open the task's menu), and still belong on paper.
  await page.emulateMedia({ media: "screen" });
  await page.goto("/crm/tasks/calendar");
  await page.getByRole("button", { name: /^New task on / }).first().click();
  const task = page.getByRole("dialog", { name: "New task" });
  await task.getByLabel("Title").fill("Call the dock");
  await task.getByRole("combobox", { name: "Linked to" }).click();
  await page.keyboard.type("Dock");
  await page.getByRole("option", { name: /^Dock Ltd/ }).click();
  await task.getByRole("button", { name: "Save" }).click();
  await expect(task).toBeHidden();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#main").getByText("Call the dock").filter({ visible: true })).toHaveCount(1);
  await expect(page.getByLabel("Go to date")).toBeHidden();
  await page.setViewportSize({ width: 720, height: 1000 }); // about a portrait page: the day list, not the grid
  await expect(page.locator("#main table")).toBeHidden();
  await expect(page.locator("#main").getByText("Call the dock").filter({ visible: true })).toHaveCount(1);
});
