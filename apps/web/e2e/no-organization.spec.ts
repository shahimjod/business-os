import path from "node:path";
import { expect, test } from "@playwright/test";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { signUpAndLogIn } from "./helpers/auth";

process.loadEnvFile(path.join(__dirname, "../../../.env"));

/** Marks every membership of the user removed, as removeMember does (app role, under each tenant's RLS context). */
async function removeAllMemberships(email: string) {
  const db = drizzle({ connection: { connectionString: process.env.DATABASE_URL_APP, max: 1 } }); // app role, never owner
  try {
    const { rows } = await db.execute<{ tenant_id: string; user_id: string }>(
      sql`select m.tenant_id, u.id as user_id from "user" u, user_memberships(u.id) m where u.email = ${email}`,
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      await db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.tenant_id', ${r.tenant_id}, true)`);
        await tx.execute(sql`update memberships set status = 'removed' where user_id = ${r.user_id}`);
      });
    }
  } finally {
    await db.$client.end();
  }
}

test("a signed-in user with no active organization sees the no-organization page and can sign out", async ({ page }) => {
  const u = await signUpAndLogIn(page, "NoOrg");
  await removeAllMemberships(u.email);

  await page.goto("/");
  await expect(page).toHaveURL(/\/no-organization$/);
  await expect(page.getByRole("heading", { name: "You are not in any organization" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});


test("a signed-in user with an active organization is redirected away from /no-organization", async ({ page }) => {
  await signUpAndLogIn(page, "ActiveMember");

  await page.goto("/no-organization");
  await expect(page).toHaveURL(/\/$/);
});