import path from "node:path";
import { expect, test } from "@playwright/test";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { expectNoSeriousA11yViolations } from "./helpers/a11y";
import { signUpAndLogIn } from "./helpers/auth";

process.loadEnvFile(path.join(__dirname, "../../../.env"));

/** Two open tasks on the company Initech, due 2030-05-10; written as the app role under the organization's RLS context. */
async function insertTasks(email: string) {
  const db = drizzle({ connection: { connectionString: process.env.DATABASE_URL_APP, max: 1 } });
  try {
    await db.transaction(async (tx) => {
      const { rows } = await tx.execute<{ tenant_id: string; user_id: string }>(
        sql`select m.tenant_id, u.id as user_id from "user" u, user_memberships(u.id) m where u.email = ${email}`,
      );
      const { tenant_id, user_id } = rows[0]!;
      await tx.execute(sql`select set_config('app.tenant_id', ${tenant_id}, true)`);
      const company = await tx.execute<{ id: string }>(
        sql`insert into companies (id, tenant_id, owner_id, name) values (gen_random_uuid(), ${tenant_id}, ${user_id}, 'Initech') returning id`,
      );
      await tx.execute(sql`
        insert into activities (id, tenant_id, subject_type, subject_id, kind, body, owner_id, actor_user_id, title, due_date)
        select gen_random_uuid(), ${tenant_id}, 'company', ${company.rows[0]!.id}::uuid, 'task', '{}', ${user_id}, ${user_id}, t, '2030-05-10'
        from unnest(array['Send the quote', 'Plan the demo']) t`);
    });
  } finally {
    await db.$client.end();
  }
}

test("search tasks in the list, keep it in the calendar, go to a date; 680 px, phone, axe", async ({ page }) => {
  const { email } = await signUpAndLogIn(page, "TaskSearch");
  await insertTasks(email);
  await page.goto("/crm/tasks");
  const table = page.getByRole("table", { name: "Tasks" });
  const box = page.getByRole("searchbox", { name: "Search tasks" });
  await expect(table).toContainText("Plan the demo");

  await box.fill("QUOTE");
  await expect(page).toHaveURL(/\/crm\/tasks\?q=QUOTE$/);
  await expect(table).not.toContainText("Plan the demo");
  await expect(table).toContainText("Send the quote");
  await expectNoSeriousA11yViolations(page);

  // The other filters and the calendar keep the search.
  await page.getByRole("radio", { name: "Anyone" }).check();
  await expect(page).toHaveURL(/\/crm\/tasks\?owner=any&q=QUOTE$/);
  await page.getByRole("navigation", { name: "Tasks", exact: true }).getByRole("link", { name: "Calendar" }).click();
  await expect(page).toHaveURL(/\/crm\/tasks\/calendar\?owner=any&q=QUOTE$/);
  await expect(box).toHaveValue("QUOTE");

  const date = page.getByLabel("Go to date");
  await date.fill("2030-05-10");
  await expect(page).toHaveURL(/month=2030-05/);
  const month = page.getByRole("table", { name: "Tasks due in May 2030" });
  await expect(month.getByRole("button", { name: "Send the quote" })).toBeVisible();
  await expect(month.getByRole("button", { name: "Plan the demo" })).toHaveCount(0);
  await page.getByRole("link", { name: "Next month" }).click();
  await expect(page).toHaveURL(/month=2030-06.*q=QUOTE/);
  await expect(date).toHaveValue(""); // the same date can be chosen again

  await page.getByRole("link", { name: "Week", exact: true }).click();
  await expect(page).toHaveURL(/view=week/);
  await date.fill("2030-05-10");
  await expect(page).toHaveURL(/day=2030-05-10/);
  await expect(page.getByRole("button", { name: "Send the quote" })).toBeVisible();

  // The month grid from 640 px, the day list below it; neither scrolls the page sideways.
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  await page.goto("/crm/tasks/calendar?month=2030-05&q=quote");
  await page.setViewportSize({ width: 680, height: 900 });
  await expect(month).toBeVisible();
  expect(await fits()).toBe(true);
  await expectNoSeriousA11yViolations(page);
  await page.screenshot({ path: test.info().outputPath("calendar-680.png") });
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(month).toBeHidden();
  await expect(page.getByRole("button", { name: "Send the quote" }).filter({ visible: true })).toBeVisible();
  expect(await fits()).toBe(true);
  await expectNoSeriousA11yViolations(page);

  await box.fill("");
  await expect(page).not.toHaveURL(/q=/);
  await expect(page.getByRole("button", { name: "Plan the demo" }).filter({ visible: true })).toBeVisible();
});
