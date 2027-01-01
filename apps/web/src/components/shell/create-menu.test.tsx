import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { visibleCommands, type Command } from "./command-registry";
import { createCommands, CreateMenu } from "./create-menu";

const command = (id: string, permission?: string): Command => ({ id, label: id, permission, perform: () => {} });
const all = [
  command("theme.toggle"),
  command("task.create", "crm.task.create"),
  command("company.create", "directory.company.create"),
  command("team.create", "org.team.manage"),
  command("deal.create", "crm.deal.create"),
  command("person.create", "directory.person.create"),
];
const ids = (allowed: string[]) => createCommands(visibleCommands(all, allowed)).map((c) => c.id);

describe("CreateMenu", () => {
  it("offers only the record commands the user may run, in menu order", () => {
    const records = ["directory.company.create", "directory.person.create", "crm.deal.create", "crm.task.create"];
    expect(ids([...records, "org.team.manage"])).toEqual(["company.create", "person.create", "deal.create", "task.create"]);
    expect(ids(["crm.task.create", "directory.person.create"])).toEqual(["person.create", "task.create"]);
  });
  it("shows no button when nothing may be created", () => {
    expect(renderToStaticMarkup(<CreateMenu commands={visibleCommands(all, [])} stale={false} />)).toBe("");
    expect(renderToStaticMarkup(<CreateMenu commands={visibleCommands(all, ["crm.deal.create"])} stale={false} />)).toContain('aria-label="Create"');
  });
});
