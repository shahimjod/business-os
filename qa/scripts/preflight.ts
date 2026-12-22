// pnpm qa:preflight — refuses unsafe targets, checks credentials exist and the app answers. Never prints secrets.
import { fileURLToPath } from "node:url";
import { assertSafeTarget, qaAccounts, qaBaseUrl } from "../lib/guard.ts";

try {
  process.loadEnvFile(fileURLToPath(new URL("../../.env", import.meta.url)));
} catch {
  // no .env: rely on the process environment
}
const base = qaBaseUrl(process.env);
try {
  assertSafeTarget(base, process.env);
  const { emails } = qaAccounts(process.env);
  const res = await fetch(new URL("/login", base), { redirect: "manual" }).catch((e: Error) => {
    throw new Error(`app not reachable at ${base} (${e.message}). Start it: see qa/README.md`);
  });
  if (res.status !== 200) throw new Error(`GET /login returned ${res.status}`);
  console.log(`QA preflight ok\n  target:   ${base}\n  accounts: ${Object.values(emails).join(", ")}\n  password: set (from env)`);
} catch (e) {
  console.error(`QA preflight FAILED: ${(e as Error).message}`);
  process.exit(1);
}
