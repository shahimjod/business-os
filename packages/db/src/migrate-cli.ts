import { fileURLToPath } from "node:url";
import { migrate } from "./migrate";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));
await migrate({ url: process.env.DATABASE_URL_OWNER! });
console.log("migrated");
