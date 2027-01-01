"use client";

import { useId, useState, type ReactNode } from "react";
import { t } from "@orbit/core/i18n";
import { Button } from "@orbit/ui";

const FIRST = 5;

export function ActivityList({ label, rows }: { label: string; rows: ReactNode[] }) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();

  return (
    <>
      <ol id={id} aria-label={label} className="flex flex-col divide-y divide-border">
        {expanded ? rows : rows.slice(0, FIRST)}
      </ol>
      {rows.length > FIRST && (
        <Button type="button" variant="ghost" className="m-2" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(!expanded)}>
          {t(expanded ? "module.activityShowLess" : "module.activityShowMore")}
        </Button>
      )}
    </>
  );
}