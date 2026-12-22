import { test as base, expect, type Page } from "@playwright/test";
import { qaAccounts, type Role } from "../../../../qa/lib/guard.ts";
import { redact } from "../../../../qa/lib/redact.ts";
import { clickAuth } from "../helpers/auth";

export { expect };

/** Opens a company from the Companies table by its link target (no dependence on client-side navigation timing). */
export async function openCompany(page: Page, name: string): Promise<void> {
  const link = page.getByRole("table", { name: "Companies" }).getByRole("link", { name, exact: true });
  await page.goto((await link.getAttribute("href"))!);
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
}

type Signals ={ consoleErrors: string[]; pageErrors: string[]; serverErrors: string[] };

/**
 * QA journey test: every page is watched for uncaught errors and 5xx responses (these fail the journey), and
 * console errors (attached as evidence only, since e.g. a deliberate bad login logs a 401).
 */
export const test = base.extend<{ signals: Signals; loginAs: (role: Role) => Promise<void> }>({
  signals: [
    async ({ page }, provide, testInfo) => {
      const s: Signals = { consoleErrors: [], pageErrors: [], serverErrors: [] };
      page.on("console", (m) => {
        if (m.type() === "error") s.consoleErrors.push(m.text());
      });
      page.on("pageerror", (e) => s.pageErrors.push(e.message));
      page.on("response", (r) => {
        if (r.status() >= 500) s.serverErrors.push(`${r.request().method()} ${new URL(r.url()).pathname} ${r.status()}`);
      });
      await provide(s);
      const secrets = [process.env.QA_PASSWORD, process.env.DEMO_PASSWORD].filter((v): v is string => !!v);
      await testInfo.attach("qa-signals.json", { body: redact(JSON.stringify(s, null, 2), { secrets }), contentType: "application/json" });
      expect(s.pageErrors, "uncaught page errors").toEqual([]);
      expect(s.serverErrors, "5xx responses").toEqual([]);
    },
    { auto: true },
  ],
  loginAs: async ({ page }, provide) => {
    await provide(async (role) => {
      const { password, emails } = qaAccounts(process.env);
      await page.goto("/login");
      await page.getByLabel("Work email").fill(emails[role]);
      await page.getByLabel("Password").fill(password);
      await clickAuth(page, "Log in");
      await expect(page.getByRole("heading", { name: "Home", level: 1 })).toBeVisible();
    });
  },
});
