"use client";
import type { ReactNode } from "react";

/** Card with a soft light under the pointer. Idea from SpotlightCard, React Bits; drawing and motion are in tailwind.css (.orbit-spotlight). */
export function SpotlightCard({ children }: { children: ReactNode }) {
  return (
    <div
      className="orbit-spotlight rounded-(--radius-md) border border-border bg-surface-1 px-4 py-3.5"
      onPointerMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty("--x", `${e.clientX - box.x}px`);
        e.currentTarget.style.setProperty("--y", `${e.clientY - box.y}px`);
      }}
    >
      {children}
    </div>
  );
}
