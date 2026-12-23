import { describe, expect, it } from "vitest";
import { ConflictError, ValidationError } from "@orbit/core";
import { en } from "@orbit/core/i18n";
import { serviceConflict } from "./service-errors";

describe("serviceConflict", () => {
  const issues = (i: object) => [{ input: undefined, ...i }] as unknown as ValidationError["issues"];
  const custom = (path: string, message: string) => new ValidationError(issues({ code: "custom", path: [path], message }));

  it.each([
    [custom("name", "at most 20 active pipelines"), "pipeline_limit"],
    [custom("pipelineId", "at most 20 active stages per pipeline"), "stage_limit"],
    [custom("ids", "ids must list every active stage of the pipeline exactly once"), "conflict"],
  ])("maps a known service issue to a catalogued conflict (%#)", (e, code) => {
    const out = serviceConflict(e);
    expect(out).toBeInstanceOf(ConflictError);
    expect((out as Error).message).toBe(code);
    expect(`errors.${code}` in en).toBe(true);
  });

  it("returns other errors unchanged", () => {
    const zod = new ValidationError(issues({ code: "too_small", path: ["name"], message: "x" }));
    const other = custom("stages", "a pipeline needs at least one won stage");
    const boom = new Error("boom");
    for (const e of [zod, other, boom]) expect(serviceConflict(e)).toBe(e);
  });
});
