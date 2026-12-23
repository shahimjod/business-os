import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

/** Every env key the web app reads. Owner/worker/superuser DB credentials are never loaded into the web process. */
export const WEB_ENV_KEYS = [
  "DATABASE_URL_APP",
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_URL",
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
