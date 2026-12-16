import js from "@eslint/js";
import tseslint from "typescript-eslint";

const boundary = {
  patterns: [
    {
      group: ["@orbit/web", "@orbit/worker"],
      message: "Modules may not import apps.",
    },
    {
      group: ["@orbit/module-*/*", "!@orbit/module-*/service", "!@orbit/module-*/events"],
      message: "Modules may import other modules only via their service/events entry points.",
    },
  ],
};

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "**/.next/**", "**/.turbo/**", "apps/web/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["packages/core/**/*.ts", "packages/modules/**/*.ts"],
    rules: { "@typescript-eslint/no-explicit-any": "error" },
  },
  {
    files: ["packages/modules/**/*.ts"],
    rules: { "no-restricted-imports": ["error", boundary] },
  },
);
