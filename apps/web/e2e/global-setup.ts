import { execSync } from "node:child_process";
import path from "node:path";

// e2e runs against the dev database `orbit` (never orbit_test, which the int suite resets).
// Migrations and the currency seed are idempotent; owner credentials stay in this process, not the web server.
export default function globalSetup() {
  const root = path.join(__dirname, "../../..");
  execSync("pnpm db:migrate", { cwd: root, stdio: "inherit" });
  execSync("pnpm db:seed", { cwd: root, stdio: "inherit" });
}
