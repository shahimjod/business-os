"use server";
import { createTeam, deleteTeam, renameTeam, setTeamMembers } from "@orbit/module-org/service";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { inShownOrg } from "@/lib/shown-org";

export async function createTeamAction(shownOrg: unknown, name: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => createTeam(ctx, { name }))));
}

export async function renameTeamAction(shownOrg: unknown, teamId: string, name: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => renameTeam(ctx, { teamId, name }))));
}

export async function deleteTeamAction(shownOrg: unknown, teamId: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => deleteTeam(ctx, { teamId }))));
}

export async function setTeamMembersAction(shownOrg: unknown, teamId: string, userIds: string[]): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => setTeamMembers(ctx, { teamId, userIds }))));
}
