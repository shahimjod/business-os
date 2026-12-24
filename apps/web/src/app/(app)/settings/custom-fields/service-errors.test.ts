import { ConflictError, ValidationError } from "@orbit/core";
import { describe, expect, it } from "vitest";
import { serviceErrorKey } from "./service-errors";

const invalid = (message: string) => new ValidationError([{ code: "custom", path: ["options"], message, input: undefined }]);

describe("serviceErrorKey", () => {
  it("names the field limits and the key race", () => {
    expect(serviceErrorKey(new ConflictError("at most 100 active fields per object type"))).toBe("settings.customFields.activeLimit");
    expect(serviceErrorKey(new ConflictError("at most 500 fields (archived included) per object type"))).toBe("settings.customFields.totalLimit");
    expect(serviceErrorKey(new ConflictError("field_key_taken"))).toBe("settings.customFields.keyTaken");
  });
  it("treats a stale option list as a conflict", () => {
    expect(serviceErrorKey(invalid("options cannot be removed; archive them"))).toBe("errors.conflict");
  });
  it("leaves everything else to the generic mapping", () => {
    expect(serviceErrorKey(new ConflictError("archived"))).toBeUndefined();
    expect(serviceErrorKey(invalid("min must not exceed max"))).toBeUndefined();
    expect(serviceErrorKey(new Error("boom"))).toBeUndefined();
  });
});
