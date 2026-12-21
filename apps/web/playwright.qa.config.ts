import path from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { assertSafeTarget, qaBaseUrl } from "../../qa/lib/guard.ts";

// QA regression journeys (saved by the orbit-qa skill). Run: pnpm qa:journeys. See qa/README.md.
try {
  process.loadEnvFile(path.join(__dirname, "../../.env")); // DEMO_PASSWORD / QA_* for local runs; set env wins
} catch {
  // no .env: rely on the process environment (CI)
}

const baseURL = qaBaseUrl(process.env);
const target = assertSafeTarget(baseURL, process.env); // refuses production and non-allow-listed hosts
const local = ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) || target.hostname.endsWith(".localhost");
const prod = process.env.E2E_PROD === "1";

export default defineConfig({
  testDir: "./e2e/journeys",
  testMatch: "**/*.journey.ts",
  outputDir: "./test-results/qa",
  snapshotPathTemplate: "{testDir}/__screenshots__/{testFilePath}/{arg}-{platform}{ext}",
  globalSetup: local ? "./e2e/journeys/global-setup.ts" : undefined,
  // Known-bug checks (@known-bug) assert the correct behaviour and are expected to fail; they report, never block CI.
  // @local-only journeys need Mailpit or the demo seed and never run against a hosted environment.
  grepInvert: process.env.CI ? (local ? /@known-bug/ : /@known-bug|@local-only/) : local ? undefined : /@local-only/,
  timeout: 90_000,
  expect: { timeout: 15_000, toHaveScreenshot: { maxDiffPixelRatio: 0.01 } },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "playwright-report/qa" }]] : "list",
  use: { baseURL, trace: "retain-on-failure", screenshot: "only-on-failure", navigationTimeout: 60_000 },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: local
    ? {
        command: `${prod ? "pnpm start" : "pnpm dev"} --port ${target.port || "3100"}`,
        url: `${baseURL}/login`,
        env: { BETTER_AUTH_URL: baseURL }, // auth origin must match the QA port (3000 is taken on dev machines)
        reuseExistingServer: !prod && !process.env.CI,
        timeout: 180_000,
      }
    : undefined,
});
