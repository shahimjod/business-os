import { expect, it } from "vitest";
import { t } from "@orbit/core/i18n";

// The service refuses on any unarchived deal, closed ones included; closing does not free a stage or pipeline.
it.each(["pipelines.stage.archiveBody", "errors.stage_has_deals", "pipelines.archiveBody", "errors.pipeline_has_deals"] as const)(
  "%s does not speak of open deals or of closing them",
  (key) => {
    expect(t(key)).not.toMatch(/open deals|or close the/i);
    expect(t(key)).toMatch(/archive/i);
  },
);
