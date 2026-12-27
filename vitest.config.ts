import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["{packages,apps,qa}/**/*.test.{ts,tsx}"], exclude: ["**/node_modules/**", "**/*.int.test.ts"] } },
      // Real database and slow machines: the 5 s default was hit in unrelated tests.
      { test: { name: "int", testTimeout: 20_000, hookTimeout: 20_000,globalSetup: ["packages/db/test/global-setup.ts"], fileParallelism: false, include: ["{packages,apps}/**/*.int.test.ts"], exclude: ["**/node_modules/**"] } },
    ],
  },
});
