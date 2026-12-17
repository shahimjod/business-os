import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate as drizzleMigrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const dir = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export async function migrate(opts: { url: string }): Promise<void> {
  const pool = new pg.Pool({ connectionString: opts.url, max: 1 });
  try {
    await drizzleMigrate(drizzle(pool), { migrationsFolder: dir("../drizzle") });
    await pool.query(readFileSync(dir("./rls.sql"), "utf8"));
  } finally {
    await pool.end();
  }
}
