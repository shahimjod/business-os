import { existsSync } from "node:fs";
import type { NextConfig } from "next";

// Monorepo: DB, auth and SMTP settings live in the root .env (Next only reads apps/web/.env*).
if (existsSync("../../.env")) process.loadEnvFile("../../.env");

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
