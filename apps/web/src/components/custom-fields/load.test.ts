import { beforeEach, expect, it, vi } from "vitest";
import { loadCustomFields, loadCustomFieldsAndLabels } from "./load";

const def = (key: string, label: string, archivedAt: Date | null, type = "text") => ({ key, label, type, helpText: null, required: false, options: null, archivedAt });
const list = vi.hoisted(() => vi.fn());
const currencies = vi.hoisted(() => vi.fn(async () => ({ base: "USD", codes: ["USD"] })));
vi.mock("@orbit/core/custom-fields", () => ({ listFieldDefinitions: list }));
vi.mock("@orbit/module-org/service", () => ({ getOrganization: async () => ({ timeZone: "UTC" }) }));
vi.mock("@/app/(app)/crm/deals/load", () => ({ loadCurrencies: currencies }));

beforeEach(() => {
  list.mockReset().mockResolvedValue([def("tier", "Tier", null), def("old", "Old", new Date(), "money")]);
  currencies.mockClear();
});

it("reads the definitions once and keeps archived fields out of everything but the labels", async () => {
  const { fields, labels } = await loadCustomFieldsAndLabels({} as never, "deal");
  expect(list).toHaveBeenCalledTimes(1);
  expect(labels).toEqual({ tier: "Tier", old: "Old" });
  expect(fields.defs.map((d) => d.key)).toEqual(["tier"]);
  // An archived money field needs no currencies.
  expect(currencies).not.toHaveBeenCalled();
  expect((await loadCustomFields({} as never, "deal")).defs.map((d) => d.key)).toEqual(["tier"]);
});
