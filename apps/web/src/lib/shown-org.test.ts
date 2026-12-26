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

/**
 * Server actions without the check, by reason. A new action fails the test below until it calls `inShownOrg`
 * or is listed here. Only list a write whose input names a record of one organization: row level security hides it from the others.
 */
const WITHOUT_CHECK = {
  readsOnly: [
    "loadMoreCompaniesAction", "loadMoreDealsAction", "loadMorePeopleAction", "loadMoreTasksAction",
    "searchCompaniesAction", "searchPeopleAction", "searchRecordsAction",
  ],
  namesARecord: [
    "archiveCompanyAction", "archiveDealAction", "archiveFieldAction", "archiveNoteAction", "archivePersonAction", "archivePipelineAction",
    "archiveStageAction", "archiveTaskAction", "archiveTaxRateAction", "bulkArchiveCompaniesAction", "bulkArchivePeopleAction",
    "bulkRestoreCompaniesAction", "bulkRestorePeopleAction", "bulkSetCompanyOwnerAction", "bulkSetPersonOwnerAction",
    "changeMemberRoleAction", // the role belongs to one organization
    "deleteTeamAction", "deleteViewAction", "markLostAction", "markWonAction", "moveDealAction", "moveStageAction",
    "renameTeamAction", "renameViewAction", "reorderFieldsAction", "reorderStagesAction", "restoreCompanyAction", "restoreDealAction",
    "restoreFieldAction", "restorePersonAction", "restoreTaxRateAction", "revokeInvitationAction", "saveCompanyAction", "saveDealAction",
    "savePersonAction", "setDefaultPipelineAction", "setTaskDoneAction", "setTeamMembersAction", "updateFieldAction", "updateNoteAction",
    "updateTaskAction",
  ],
  choosesTheOrganization: ["acceptInviteAction", "switchOrgAction"],
};

describe("server actions", () => {
  const src = fileURLToPath(new URL("..", import.meta.url));
  const actions = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .map((file) => readFileSync(`${src}/${file}`, "utf8"))
    .filter((text) => /^\s*["']use server["']/m.test(text))
    // One part per export, up to the next one; any other form than `export async function` shows up under its first line.
    .flatMap((text) => text.split(/^export /m).slice(1).filter((part) => !/^(type|interface) /.test(part)))
    .map((part) => ({ name: /^async function (\w+)/.exec(part)?.[1] ?? part.split("\n")[0]!, checked: /\b(inShownOrg|importChunk)\(shownOrg\b/.test(part) }));

  it("are found", () => {
    expect(actions.map((a) => a.name)).toEqual(expect.arrayContaining(["createCompanyAction", "importPeopleChunkAction", "switchOrgAction"]));
  });

  it("all check the shown organization, or say why not", () => {
    expect(actions.filter((a) => !a.checked).map((a) => a.name).sort()).toEqual(Object.values(WITHOUT_CHECK).flat().sort());
  });
});
