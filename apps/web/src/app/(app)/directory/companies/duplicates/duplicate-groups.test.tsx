import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DuplicateGroups, type Group } from "./duplicate-groups";

// The root vitest config has no "@/" alias; neither test renders a dialog.
vi.mock("@/components/directory/merge-dialog", () => ({ MergeDialog: () => null, RecordLabel: () => null }));

const records = [{ id: "a", name: "Dup", details: [] }, { id: "b", name: "Dup", details: [] }];
const group = (title: string): Group => ({ title, count: 25, records });

/** Keys of the group cards. The component holds no state, so it can be called as a function. */
function cardKeys(node: ReactNode): string[] {
  if (Array.isArray(node)) return node.flatMap(cardKeys);
  if (!isValidElement(node)) return [];
  const el = node as ReactElement<{ group?: Group; children?: ReactNode }>;
  return el.props.group ? [String(el.key)] : cardKeys(el.props.children);
}

describe("DuplicateGroups", () => {
  it("keeps apart two groups that show the same records, or a card outlives its group", () => {
    const keys = cardKeys(DuplicateGroups({ kind: "company", groups: [group("Same domain: dup.example"), group("Same name: Dup")], truncated: false, canMerge: true }));
    expect(new Set(keys).size).toBe(2);
  });

  it("asks only someone who may merge to merge for more groups", () => {
    const render = (canMerge: boolean) => renderToStaticMarkup(<DuplicateGroups kind="company" groups={[]} truncated canMerge={canMerge} />);
    expect(render(true)).toContain("Merge some to see more.");
    expect(render(false)).toContain("groups are shown.");
    expect(render(false)).not.toContain("Merge some");
  });
});
