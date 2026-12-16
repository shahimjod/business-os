import { sql } from "drizzle-orm";
import { appDb, type Db } from "@orbit/db";

export type AppTx = Parameters<Parameters<Db["transaction"]>[0]>[0];

let db: Db | undefined;

/** Point withTenant at a specific db (tests only, via @orbit/core/testing). Production uses appDb() from DATABASE_URL_APP, created lazily. */
export const setAppDb = (d: Db | undefined): void => {
  if (process.env.NODE_ENV !== "test") throw new Error("setAppDb is only available when NODE_ENV=test");
  db = d;
};
const get = (): Db => (db ??= appDb());

export function withTenant<T>(tenantId: string, fn: (tx: AppTx) => Promise<T>): Promise<T> {
  return get().transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
    return fn(tx);
  });
}

/** Global/auth tables only: no tenant context, so tenant tables return no rows. */
export function withoutTenant<T>(fn: (tx: AppTx) => Promise<T>): Promise<T> {
  return get().transaction(fn);
}
