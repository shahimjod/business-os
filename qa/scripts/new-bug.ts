// pnpm qa:bug <input.json> [evidenceDir] — writes qa/bugs/BUG-NNN.md and copies redacted evidence.
// input.json fields: see BugInput in qa/lib/bug.ts. Images are copied as-is; text files are redacted first.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nextBugId, parseBugInput, renderBug } from "../lib/bug.ts";
import { redact } from "../lib/redact.ts";

const [inputPath, evidenceDir] = process.argv.slice(2);
if (!inputPath) {
  console.error("usage: pnpm qa:bug <input.json> [evidenceDir]");
  process.exit(1);
}

const bugsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "bugs");
mkdirSync(bugsDir, { recursive: true });
const secrets = [process.env.QA_PASSWORD, process.env.DEMO_PASSWORD].filter((s): s is string => !!s);
const input = parseBugInput(JSON.parse(readFileSync(inputPath, "utf8")));
const id = nextBugId(readdirSync(bugsDir));

const evidence: string[] = [];
if (evidenceDir && existsSync(evidenceDir)) {
  const out = path.join(bugsDir, "evidence", id);
  mkdirSync(out, { recursive: true });
  for (const f of readdirSync(evidenceDir)) {
    const src = path.join(evidenceDir, f);
    if (/\.(png|jpe?g)$/i.test(f)) copyFileSync(src, path.join(out, f));
    else if (/\.(json|txt|log|md)$/i.test(f)) writeFileSync(path.join(out, f), redact(readFileSync(src, "utf8"), { secrets }));
    else continue; // traces/zips can hold cookies: not copied
    evidence.push(`${id}/${f}`);
  }
}

const file = path.join(bugsDir, `${id}.md`);
writeFileSync(file, renderBug(id, input, { secrets, evidence, date: new Date().toISOString().slice(0, 10) }));
console.log(`${id} written: ${path.relative(process.cwd(), file)} (${evidence.length} evidence files)`);
