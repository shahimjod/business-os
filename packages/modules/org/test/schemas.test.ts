import { describe, expect, it } from "vitest";
import {
  acceptInvitationInput,
  changeMemberRoleInput,
  createOrganizationInput,
  createTaxRateInput,
  createTeamInput,
  removeMemberInput,
  renameTeamInput,
  setTeamMembersInput,
  switchOrganizationInput,
  updateOrganizationInput,
  updateTaxRateInput,
} from "../src/schemas";

const id = "0190f100-0000-7000-8000-00000000000a";
const tax = { name: "VAT", rateBps: 500, inclusive: false, compound: false, reverseCharge: false };

describe("characters that Postgres cannot store are refused", () => {
  const bad = "a\u0000b";
  it.each([
    ["organization name at sign-up", createOrganizationInput, { userId: "u", name: "Acme" }, { name: bad }],
    ["organization name", updateOrganizationInput, { name: "Acme" }, { name: bad }],
    ["team name", createTeamInput, { name: "Sales" }, { name: bad }],
    ["renamed team", renameTeamInput, { teamId: id, name: "Sales" }, { name: bad }],
    ["team member id", setTeamMembersInput, { teamId: id, userIds: ["u"] }, { userIds: [bad] }],
    ["member id on a role change", changeMemberRoleInput, { userId: "u", roleId: id }, { userId: bad }],
    ["removed member id", removeMemberInput, { userId: "u", reassignToUserId: "v" }, { userId: bad }],
    ["new owner id", removeMemberInput, { userId: "u", reassignToUserId: "v" }, { reassignToUserId: bad }],
    ["invitation token", acceptInvitationInput, { token: "t" }, { token: bad }],
    ["session id", switchOrganizationInput, { tenantId: id, sessionId: "s" }, { sessionId: bad }],
    ["tax name", createTaxRateInput, tax, { name: bad }],
    ["tax region", createTaxRateInput, { ...tax, regionTag: "AE" }, { regionTag: bad }],
    ["changed tax name", updateTaxRateInput, { id, name: "VAT" }, { name: bad }],
  ])("%s", (_, schema, good, change) => {
    expect(schema.safeParse(good).success).toBe(true);
    expect(schema.safeParse({ ...good, ...change }).success).toBe(false);
  });
});
