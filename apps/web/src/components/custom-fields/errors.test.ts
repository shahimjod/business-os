import { describe, expect, it } from "vitest";
import { ConflictError, ValidationError } from "@orbit/core";
import { runAction } from "../../lib/action-result";
import { byCustomField } from "./errors";

const issue = (path: string[], message: string) => ({ code: "custom" as const, path, message, input: undefined });

describe("byCustomField", () => {
  it("reports each custom field under its own key and leaves other errors alone", async () => {
    const e = new ValidationError([issue(["name"], "x"), issue(["customFields", "tier"], "required"), issue(["customFields", "budget", "amount"], "x"), issue(["customFields"], "too big")]);
    expect(await runAction(() => byCustomField(Promise.reject(e)))).toEqual({
      ok: false,
      fieldErrors: { name: "Check this value.", "customFields.tier": "This field is required.", "customFields.budget": "Check this value.", customFields: "Check this value." },
    });
  });
  it("passes results and other errors through", async () => {
    expect(await byCustomField(Promise.resolve(1))).toBe(1);
    await expect(byCustomField(Promise.reject(new ConflictError("archived")))).rejects.toBeInstanceOf(ConflictError);
  });
});
