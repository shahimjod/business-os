import type { NextConfig } from "next";
import { loadWebEnv } from "./src/lib/web-env";

// Monorepo: settings live in the root .env (Next only reads apps/web/.env*). Allow-listed keys only.
loadWebEnv("../../.env");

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
