import { useSyncExternalStore } from "react";

export type Command = { id: string; label: string; keywords?: string[]; permission?: string; perform: () => void };

const commands = new Map<string, Command>();
const listeners = new Set<() => void>();
const EMPTY: Command[] = [];
let snapshot: Command[] = EMPTY;

const changed = () => {
  snapshot = [...commands.values()];
  for (const l of listeners) l();
};

/** Adds (or replaces, by id) a palette command. Returns an unregister function. */
export function registerCommand(cmd: Command): () => void {
  commands.set(cmd.id, cmd);
  changed();
  return () => {
    if (commands.get(cmd.id) !== cmd) return; // already replaced by a newer registration
    commands.delete(cmd.id);
    changed();
  };
}

export const getCommands = (): Command[] => snapshot;

/** Commands without a permission, or whose permission is in `allowed` (computed server-side from grants). */
export const visibleCommands = (cmds: Command[], allowed: readonly string[]): Command[] =>
  cmds.filter((c) => !c.permission || allowed.includes(c.permission));

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const useCommands = (): Command[] => useSyncExternalStore(subscribe, getCommands, () => EMPTY);
