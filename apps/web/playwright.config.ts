import { defineConfig, devices } from "@playwright/test";

const port = process.env.E2E_PORT || "3000"; // another one for a second checkout on the same machine
const baseURL = `http://localhost:${port}`;

// E2E_PROD=1: run the production build via `next start` (CI). Default: `next dev`.
const prod = process.env.E2E_PROD === "1";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { timezoneId: "UTC", baseURL, trace: "retain-on-failure", navigationTimeout: 60_000 },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: prod ? "pnpm start" : "pnpm dev", // prod mode expects `pnpm build` first
    env: { PORT: port, BETTER_AUTH_URL: baseURL }, // the trusted origin and the email links must match the port
    url: baseURL,
    reuseExistingServer: !prod && !process.env.CI, // never reuse a dev server when testing the prod build
    timeout: 180_000,
  },
});
