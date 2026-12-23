import { fileURLToPath } from "node:url";
import pg from "pg";
import { workerDb } from "@orbit/db";
import { loadWorkerEnv } from "./env";
import { dispatchBatch } from "./outbox-dispatcher";

// Local dev reads the root .env (allow-listed keys only); in Docker the env comes from the container and no file exists.
loadWorkerEnv(fileURLToPath(new URL("../../../.env", import.meta.url)));

const url = process.env.DATABASE_URL_WORKER;
if (!url) throw new Error("DATABASE_URL_WORKER not set");

const db = workerDb(url);
let stopping = false;

// Serialize local dispatches; a NOTIFY during a run triggers one more pass.
let inflight: Promise<void> | undefined;
let again = false;
function run(): Promise<void> {
  if (inflight) {
    again = true;
    return inflight;
  }
  inflight = (async () => {
    try {
      do {
        again = false;
        const r = await dispatchBatch({ db });
        if (r.processed || r.failed || r.dropped) console.log("dispatched", r);
      } while (again && !stopping);
    } catch (e) {
      console.error("dispatch failed", e);
    } finally {
      inflight = undefined;
    }
  })();
  return inflight;
}

// LISTEN is only a latency optimisation; the 2s poll is the safety net, so a dropped listener just reconnects.
let listener: pg.Client | undefined;
async function listen(): Promise<void> {
  if (stopping) return;
  const c = new pg.Client({ connectionString: url });
  listener = c;
  c.on("notification", () => void run());
  c.on("error", (e) => {
    console.error("listener error", e);
    listener = undefined;
    c.end().catch(() => {});
    if (!stopping) setTimeout(() => void listen(), 2000);
  });
  try {
    await c.connect();
    await c.query("LISTEN outbox");
  } catch (e) {
    c.emit("error", e);
  }
}

const tick = setInterval(() => void run(), 2000);
await listen();
void run();
console.log("worker started");

async function shutdown(): Promise<void> {
  if (stopping) return;
  stopping = true;
  clearInterval(tick);
  const l = listener;
  listener = undefined;
  if (l) await l.query("UNLISTEN outbox").catch(() => {}).then(() => l.end()).catch(() => {});
  await inflight;
  await db.$client.end();
  console.log("worker stopped");
  process.exit(0);
}
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
