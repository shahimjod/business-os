import { execSync } from "node:child_process";
import path from "node:path";

// Local QA runs only (the config skips this for hosted targets). All three steps are idempotent; the demo seed
// refuses production and non-local databases itself. Its output is not echoed: it can print a generated password.
export default function globalSetup() {
  const root = path.join(__dirname, "../../../..");
  execSync("pnpm db:migrate", { cwd: root, stdio: "inherit" });
  execSync("pnpm db:seed", { cwd: root, stdio: "inherit" });
  // The seed reads DEMO_PASSWORD only; journeys log in with QA_PASSWORD first, so seed with that same value.
  const password = process.env.QA_PASSWORD || process.env.DEMO_PASSWORD;
  execSync("pnpm db:seed:demo", { cwd: root, stdio: "ignore", env: { ...process.env, DEMO_PASSWORD: password } });
}
