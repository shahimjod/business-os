
"use client";

import { t } from "@orbit/core/i18n";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@orbit/ui";
import { useRouter } from "next/navigation";

type PipelinePickerProps = {
  pipelines: { id: string; name: string }[];
  current: string;
};

export function PipelinePicker({
  pipelines,
  current,
}: PipelinePickerProps) {
  const router = useRouter();

  if (pipelines.length <= 1) return null;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor="crm-pipeline" className="text-sm font-medium text-text">
        {t("crm.dashboard.pipeline")}
      </label>

      <Select
        value={current}
        onValueChange={(id) => router.push(`/crm?pipeline=${id}`)}
      >
        <SelectTrigger id="crm-pipeline" aria-label={t("crm.dashboard.pipeline")}>
          <SelectValue />
        </SelectTrigger>

        <SelectContent>
          {pipelines.map((pipeline) => (
            <SelectItem key={pipeline.id} value={pipeline.id}>
              {pipeline.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
