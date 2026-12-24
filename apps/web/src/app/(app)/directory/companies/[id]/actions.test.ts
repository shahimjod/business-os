import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConflictError } from "@orbit/core";
import { setCompanyOwner, updateCompany } from "@orbit/module-directory/service";
import { saveCompanyAction } from "./actions";

vi.mock("@orbit/module-directory/service", () => ({ updateCompany: vi.fn(), setCompanyOwner: vi.fn() }));
// The root vitest config has no "@/" alias, so each aliased import is pointed at its real file here.
vi.mock("@/lib/action-result", () => import("../../../../../lib/action-result"));
vi.mock("@/lib/request-context", () => ({ getRequestContext: vi.fn(async () => ({})) }));

describe("saveCompanyAction", () => {
  beforeEach(() => void vi.resetAllMocks());

  it("says the fields were saved when only the owner step fails", async () => {
    vi.mocked(setCompanyOwner).mockRejectedValue(new ConflictError("conflict"));
    expect(await saveCompanyAction("c1", { phone: "1" }, "u2")).toMatchObject({ ok: false, saved: true });
  });

  it("does not say saved when the update itself fails, and skips the owner", async () => {
    vi.mocked(updateCompany).mockRejectedValue(new ConflictError("conflict"));
    expect(await saveCompanyAction("c1", { phone: "1" }, "u2")).toMatchObject({ ok: false, saved: false });
    expect(setCompanyOwner).not.toHaveBeenCalled();
  });

  it("makes no update call when no field changed", async () => {
    await saveCompanyAction("c1", {}, "u2");
    expect(updateCompany).not.toHaveBeenCalled();
    expect(setCompanyOwner).toHaveBeenCalled();
  });
});
