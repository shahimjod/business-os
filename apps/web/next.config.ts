import type { NextConfig } from "next";
import { PHASE_PRODUCTION_SERVER } from "next/constants";
import { assertProductionConfig, loadWebEnv } from "./src/lib/web-env";

// Monorepo: settings live in the root .env (Next only reads apps/web/.env*). Allow-listed keys only.
loadWebEnv("../../.env");

const prod = process.env.NODE_ENV === "production";

// Static CSP. 'unsafe-inline' scripts: Next's inline bootstrap + the pre-paint theme script (nonce-based CSP deferred).
// 'unsafe-eval' only in dev (React dev tooling / HMR).
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${prod ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  experimental: { authInterrupts: true }, // forbidden() for the settings 403 view
  // Invite/reset tokens live in URLs (no Referer); nothing may frame the app (clickjacking).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: csp },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          ...(prod ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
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

// Startup check for `next start` only (not build/dev): refuse http origins and the example/weak secret.
export default function config(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_SERVER) assertProductionConfig(process.env);
  return nextConfig;
}
