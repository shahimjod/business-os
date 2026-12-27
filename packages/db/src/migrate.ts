import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { NodePgSession } from "drizzle-orm/node-postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import pg from "pg";

const dir = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** `migrationsFolder` is for tests. */
export async function migrate(opts: { url: string; migrationsFolder?: string }): Promise<void> {
  const pool = new pg.Pool({ connectionString: opts.url, max: 1 });
  const config = { migrationsFolder: opts.migrationsFolder ?? dir("../drizzle") };
  const rls = readFileSync(dir("./rls.sql"), "utf8");
  try {
    // As drizzle's own migrate(), plus the RLS script inside its one transaction: a tenant table is never committed without forced RLS.
    const migrations = readMigrationFiles(config);
    migrations.at(-1)?.sql.push(rls);
    const dialect = new PgDialect();
    await dialect.migrate(migrations, new NodePgSession(pool, dialect, undefined), config);
    // Also without a new migration: repairs a table that was changed by hand.
    await pool.query(rls);
  } finally {
    await pool.end();
  }
}
