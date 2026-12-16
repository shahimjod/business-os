import pg from "pg";
import { PgBoss } from "pg-boss";
import { dispatchBatch } from "./outbox-dispatcher";

const url = process.env.DATABASE_URL_WORKER;
if (!url) throw new Error("DATABASE_URL_WORKER not set");

const boss = new PgBoss(url);
const listener = new pg.Client({ connectionString: url });

// Serialize local dispatches; a NOTIFY during a run triggers one more pass.
let running = false;
let again = false;
async function run(): Promise<void> {
  if (running) return void (again = true);
  running = true;
  try {
    do {
      again = false;
      await dispatchBatch();
    } while (again);
  } catch (e) {
    console.error("dispatch failed", e);
  } finally {
    running = false;
  }
}

await boss.start();
await boss.createQueue("outbox-dispatch");
await boss.work("outbox-dispatch", async () => run());
await boss.schedule("outbox-dispatch", "*/1 * * * *"); // pg-boss cron is minute-granular; the 2s tick below is the real cadence
const tick = setInterval(() => void run(), 2000);

await listener.connect();
listener.on("notification", () => void run());
await listener.query("LISTEN outbox");

const shutdown = async () => {
  clearInterval(tick);
  await listener.end();
  await boss.stop();
  process.exit(0);
};
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
