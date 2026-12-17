import type { NextConfig } from "next";
import { loadWebEnv } from "./src/lib/web-env";

// Monorepo: settings live in the root .env (Next only reads apps/web/.env*). Allow-listed keys only.
loadWebEnv("../../.env");

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  experimental: { authInterrupts: true }, // forbidden() for the settings 403 view
  // Invite/reset tokens live in URLs (no Referer); nothing may frame the app (clickjacking). A full CSP comes later.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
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
