import { sql } from "drizzle-orm";
import { appDb } from "@orbit/db";
import { connection } from "next/server";

let db: ReturnType<typeof appDb> | undefined;

export async function GET(): Promise<Response> {
  // Cache Components would prerender this GET at build time; the try/catch below would swallow the bail-out.
  await connection();
  try {
    db ??= appDb();

    await db.execute(sql`SELECT 1`);

    return Response.json(
      { status: "ok" },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch {
    return Response.json(
      { status: "error" },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }
}
