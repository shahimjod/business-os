import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConflictError, ValidationError } from "@orbit/core";
import { setCompanyOwner, updateCompany } from "@orbit/module-directory/service";
import { saveCompanyAction } from "./actions";

vi.mock("@orbit/module-directory/service", () => ({ updateCompany: vi.fn(), setCompanyOwner: vi.fn() }));
// The root vitest config has no "@/" alias, so each aliased import is pointed at its real file here.
vi.mock("@/lib/action-result", () => import("../../../../../lib/action-result"));
vi.mock("@/components/custom-fields/errors", () => import("../../../../../components/custom-fields/errors"));
vi.mock("@/lib/shown-org", () => import("../../../../../lib/shown-org"));
vi.mock("@/lib/request-context", () => ({ getRequestContext: vi.fn(async () => ({ tenantId: "org" })) }));
vi.mock("../../../../../lib/request-context", () => ({ getRequestContext: vi.fn(async () => ({ tenantId: "org" })) }));

describe("saveCompanyAction", () => {
  beforeEach(() => void vi.resetAllMocks());

  it("says the fields were saved when only the owner step fails", async () => {
    vi.mocked(setCompanyOwner).mockRejectedValue(new ConflictError("conflict"));
    expect(await saveCompanyAction("org", "c1", { phone: "1" }, "u2")).toMatchObject({ ok: false, saved: true });
  });

  it("does not say saved when the update itself fails, and skips the owner", async () => {
    vi.mocked(updateCompany).mockRejectedValue(new ConflictError("conflict"));
    expect(await saveCompanyAction("org", "c1", { phone: "1" }, "u2")).toMatchObject({ ok: false, saved: false });
    expect(setCompanyOwner).not.toHaveBeenCalled();
  });

  it("makes no update call when no field changed", async () => {
    await saveCompanyAction("org", "c1", {}, "u2");
    expect(updateCompany).not.toHaveBeenCalled();
    expect(setCompanyOwner).toHaveBeenCalled();
  });

  it("reports a refused custom field at that field", async () => {
    vi.mocked(updateCompany).mockRejectedValue(new ValidationError([{ code: "custom", path: ["customFields", "tier"], message: "required", input: undefined }]));
    expect(await saveCompanyAction("org", "c1", { customFields: { tier: null } })).toMatchObject({ ok: false, saved: false, fieldErrors: { "customFields.tier": "This field is required." } });
  });
});
