import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { t } from "@orbit/core/i18n";
import { describe, expect, it, vi } from "vitest";
import { inShownOrg } from "./shown-org";

vi.mock("./request-context", () => ({ getRequestContext: async () => ({ tenantId: "org-b", grants: [] }) }));

describe("inShownOrg", () => {
  const run = vi.fn(async (ctx: { tenantId: string }) => ({ ok: true as const, data: ctx.tenantId }));

  it("runs for the active organization", async () => {
    expect(await inShownOrg("org-b", run)).toEqual({ ok: true, data: "org-b" });
  });

  it.each([["another organization", "org-a"], ["nothing", undefined], ["an empty value", ""], ["a look-alike", { toString: () => "org-b" }], ["a list", ["org-b"]]])(
    "refuses %s and does not run",
    async (_label, shown) => {
      run.mockClear();
      expect(await inShownOrg(shown, run)).toEqual({ ok: false, orgSwitched: true, toast: t("errors.orgSwitched") });
      expect(run).not.toHaveBeenCalled();
    },
  );
});

/** Server actions without the check, each with its reason. Naming a record is none: a page can show the active organization's records under the old header. */
const WITHOUT_CHECK: Record<string, string> = {
  acceptInviteAction: "outside the shell; it chooses the organization",
  switchOrgAction: "chooses the organization; it must work from a page that shows another one",
  loadMoreDealsAction: "reads only",
  loadMorePeopleAction: "reads only",
  loadMoreTasksAction: "reads only",
  searchCompaniesAction: "reads only",
  searchPeopleAction: "reads only",
  searchRecordsAction: "reads only",
};

/**
 * The exports of a file with server actions, and whether each returns through the check in its own body. Any other form than
 * `export async function` shows up under its first line, and so do the exports of a file with an inline action.
 * It reads text, so it does not see: a write before the check, an action in `packages/`, a route handler that writes, and a client
 * that sends another organization than `useOrgAction` does. None exists today.
 */
function serverActions(source: string) {
  const text = source.replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, "");
  if (!/["']use server["']/.test(text)) return [];
  return text
    .split(/^export /m)
    .slice(1)
    .filter((part) => !/^(type|interface) /.test(part))
    .map((part) => {
      const body = part.split(/^}/m)[0]!;
      return { name: /^async function (\w+)/.exec(part)?.[1] ?? part.split("\n")[0]!, checked: /^  return (inShownOrg|importChunk)\(shownOrg,/m.test(body) };
    });
}

describe("server actions", () => {
  const src = fileURLToPath(new URL("..", import.meta.url));
  const actions = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .flatMap((file) => serverActions(readFileSync(`${src}/${file}`, "utf8").replaceAll("\r\n", "\n")));

  it("are found", () => {
    expect(actions.map((a) => a.name)).toEqual(expect.arrayContaining(["createCompanyAction", "importPeopleChunkAction", "switchOrgAction"]));
  });

  it("all check the shown organization, or say why not", () => {
    expect(actions.filter((a) => !a.checked).map((a) => a.name).sort()).toEqual(Object.keys(WITHOUT_CHECK).sort());
  });

  const action = "export async function a(shownOrg: unknown) {\n";
  it.each([
    ["the check in the action", `"use server";\n${action}  return inShownOrg(shownOrg, run);\n}`, true],
    ["the check in a helper after the action", `"use server";\n${action}  return run();\n}\nfunction b() {\n  return inShownOrg(shownOrg, run);\n}`, false],
    ["the check in a comment", `"use server";\n${action}  // return inShownOrg(shownOrg, run);\n  /*\n  return inShownOrg(shownOrg, run);\n  */\n  return run();\n}`, false],
    ["an inline action", `export default function Page() {\n  return <form action={async () => { "use server"; await run(); }} />;\n}`, false],
  ])("with %s", (_label, source, checked) => {
    expect(serverActions(source).map((a) => a.checked)).toEqual([checked]);
  });
});
