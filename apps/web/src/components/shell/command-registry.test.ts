import { describe, expect, it } from "vitest";
import { getCommands, registerCommand, visibleCommands } from "./command-registry";

const noop = () => {};

describe("command registry", () => {
  it("registers, replaces by id, and unregisters", () => {
    const offA = registerCommand({ id: "a", label: "A", perform: noop });
    const a2 = { id: "a", label: "A2", perform: noop };
    const offA2 = registerCommand(a2);
    expect(getCommands().filter((c) => c.id === "a")).toEqual([a2]);
    offA(); // stale unregister must not remove the replacement
    expect(getCommands()).toContain(a2);
    offA2();
    expect(getCommands().some((c) => c.id === "a")).toBe(false);
  });

  it("hides commands whose permission the user lacks", () => {
    const cmds = [
      { id: "open", label: "Open", perform: noop },
      { id: "invite", label: "Invite", permission: "org.member.invite", perform: noop },
      { id: "team", label: "Team", permission: "org.team.manage", perform: noop },
    ];
    expect(visibleCommands(cmds, ["org.member.invite"]).map((c) => c.id)).toEqual(["open", "invite"]);
  });
});
