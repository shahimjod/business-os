import { fileURLToPath } from "node:url";
import { ownerDb } from "@orbit/db";
import { DEMO_USERS } from "./data";
import { assertDevOnly, seedDemo } from "./seed-demo";

try {
  process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));
} catch {
  // no .env: rely on the process environment
}
assertDevOnly([process.env.DATABASE_URL_OWNER, process.env.DATABASE_URL_APP]);

async function main(): Promise<void> {
  const owner = ownerDb();
  try {
    const r = await seedDemo(owner, { password: process.env.DEMO_PASSWORD || undefined, reset: process.argv.includes("--reset") });
    if (!r.created) {
      console.log("demo tenant exists (use --reset to recreate)");
    } else {
      console.log("demo tenant created: Northwind Traders");
      for (const u of DEMO_USERS) console.log(`  ${u.key.padEnd(7)} ${u.email}`);
      console.log(r.password ? `password (shown once): ${r.password}` : "password: value of DEMO_PASSWORD");
    }
  } finally {
    await owner.$client.end();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exitCode = 1;
});
