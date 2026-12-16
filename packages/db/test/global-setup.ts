import { fileURLToPath } from "node:url";
import pg from "pg";
import { migrate } from "../src/migrate";
import { ownerDb } from "../src/client";
import { seedCurrencies } from "../src/seed";

export default async function setup() {
  process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));
  const url = process.env.DATABASE_URL_TEST_OWNER!;
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  await pool.query(`
    DROP SCHEMA IF EXISTS public CASCADE;
    DROP SCHEMA IF EXISTS drizzle CASCADE;
    CREATE SCHEMA public;
    GRANT USAGE ON SCHEMA public TO orbit_app, orbit_worker;`);
  await pool.end();
  // vector is not a trusted extension: only this statement runs as superuser (local dev creds, override via DATABASE_URL_TEST_SUPERUSER).
  const su = new URL(process.env.DATABASE_URL_TEST_SUPERUSER ?? url);
  if (!process.env.DATABASE_URL_TEST_SUPERUSER) { su.username = "postgres"; su.password = "postgres"; }
  const suPool = new pg.Pool({ connectionString: su.toString(), max: 1 });
  await suPool.query("CREATE EXTENSION IF NOT EXISTS vector");
  await suPool.end();
  await migrate({ url });
  const db = ownerDb(url);
  await seedCurrencies(db);
  await db.$client.end();
}
