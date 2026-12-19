import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

/** Every env key the web app reads. Owner/worker/superuser DB credentials are never loaded into the web process. */
export const WEB_ENV_KEYS = [
  "DATABASE_URL_APP",
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_URL",
  "TRUSTED_IP_HEADER",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_SECURE",
  "SMTP_USER",
  "SMTP_PASSWORD",
  "MAIL_FROM",
] as const;

/** Allow-listed subset of a parsed env file. */
export function pickWebEnv(parsed: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of WEB_ENV_KEYS) if (parsed[k] !== undefined) out[k] = parsed[k];
  return out;
}

/** Load allow-listed keys from a (root) .env file; values already in the environment win. */
export function loadWebEnv(path: string, env: Record<string, string | undefined> = process.env): void {
  if (!existsSync(path)) return;
  for (const [k, v] of Object.entries(pickWebEnv(parseEnv(readFileSync(path, "utf8"))))) env[k] ??= v;
}

/** The .env.example value; a production process must never run with it. */
export const EXAMPLE_SECRET = "change-me-dev-only-secret-at-least-32-chars";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Startup check for a production server: https origin and a real secret.
 * Escape hatch for local prod e2e only (CI E2E_PROD=1 against next start): http and the example secret are
 * accepted when E2E_PROD=1 and the URL is loopback, so it cannot apply to a reachable deployment.
 */
export function assertProductionConfig(env: Record<string, string | undefined>): void {
  const raw = env.BETTER_AUTH_URL;
  if (!raw) throw new Error("BETTER_AUTH_URL must be set in production");
  const url = new URL(raw);
  const localE2e = env.E2E_PROD === "1" && LOOPBACK.has(url.hostname);
  if (url.protocol !== "https:" && !localE2e) throw new Error("BETTER_AUTH_URL must use https in production");
  const secret = env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET must be set in production");
  if (secret.length < 32) throw new Error("BETTER_AUTH_SECRET must be at least 32 characters");
  if (secret === EXAMPLE_SECRET && !localE2e) throw new Error("BETTER_AUTH_SECRET is the .env.example value; generate a real one");
}
