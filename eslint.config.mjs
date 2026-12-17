import js from "@eslint/js";
import tseslint from "typescript-eslint";

const boundary = {
  patterns: [
    {
      group: ["@orbit/web", "@orbit/worker"],
      message: "Modules may not import apps.",
    },
    {
      regex: "^@orbit/module-[^/]+$|^@orbit/module-[^/]+/(?!service$|events$)",
      message: "Modules may import other modules only via their service/events entry points.",
    },
    {
      group: ["../../*/src/*", "**/modules/*/src/*"],
      message: "No relative imports into another module.",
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
