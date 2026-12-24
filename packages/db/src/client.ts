import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const make = (url: string | undefined, envKey: string, max?: number) => {
  const connectionString = url ?? process.env[envKey];
  if (!connectionString) throw new Error(`${envKey} not set`);
  return drizzle(new pg.Pool({ connectionString, max, connectionTimeoutMillis: 10_000 }), { schema });
};

export const ownerDb = (url?: string) => make(url, "DATABASE_URL_OWNER");
export const appDb = (url?: string, opts?: { max?: number }) => make(url, "DATABASE_URL_APP", opts?.max);
export const workerDb = (url?: string) => make(url, "DATABASE_URL_WORKER");
export type Db = ReturnType<typeof ownerDb>;
