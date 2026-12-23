import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

/** Every env key the worker reads. Owner/app DB credentials and auth/mail secrets are never loaded into the worker. */
export const WORKER_ENV_KEYS = ["DATABASE_URL_WORKER"] as const;

/** Load allow-listed keys from a (root) .env file if present; values already in the environment win (Docker). */
export function loadWorkerEnv(path: string, env: Record<string, string | undefined> = process.env): void {
  if (!existsSync(path)) return;
  const parsed = parseEnv(readFileSync(path, "utf8"));
  for (const k of WORKER_ENV_KEYS) if (parsed[k] !== undefined) env[k] ??= parsed[k];
}
