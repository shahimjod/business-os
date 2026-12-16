import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["{packages,apps}/**/*.test.ts"], exclude: ["**/node_modules/**", "**/*.int.test.ts"] } },
      { test: { name: "int", include: ["{packages,apps}/**/*.int.test.ts"], exclude: ["**/node_modules/**"] } },
    ],
  },
});
