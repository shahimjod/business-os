import type { ReactNode } from "react";

/** One line of table text: cut with an ellipsis, in full on hover and on paper. */
export function CellText({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <span title={text} className="block max-w-[28ch] truncate print:max-w-none print:whitespace-normal">
      {children ?? text}
    </span>
  );
}
