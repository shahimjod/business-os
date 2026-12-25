import { describe, expect, it } from "vitest";
import { buildCustomFieldsSchema } from "@orbit/core/custom-fields";
import { adoptNewFields, createCustomFields, customForm, diffCustomFields, localToIso, optionsFor, type CustomFieldDef, type CustomFields, type CustomForm } from "./values";

const def = (type: CustomFieldDef["type"], over: Partial<CustomFieldDef> = {}): CustomFieldDef => ({
  key: type, label: type, type, helpText: null, required: false, options: null, ...over,
});
const tiers = { options: [{ value: "gold", label: "Gold" }, { value: "silver", label: "Silver", archived: true }, { value: "tin", label: "Tin" }] };
const fields: CustomFields = {
  defs: [
    def("text"), def("long_text"), def("number"), def("money"), def("date"), def("datetime"), def("boolean"),
    def("select", { options: tiers }), def("multi_select", { options: tiers }), def("email"), def("url"), def("phone"),
  ],
  currencies: { base: "EUR", codes: ["EUR", "JPY"] },
  timeZone: "Asia/Colombo",
};
const stored = {
  text: "Hello", long_text: "a\nb", number: 1.5, money: { amount: "-5", currency: "EUR" }, date: "2026-12-24", datetime: "2026-12-24T20:00:30.000Z",
  boolean: true, select: "silver", multi_select: ["tin", "silver"], email: "a@b.co", url: "https://b.co", phone: "+94 1",
};
const base = customForm(fields, stored);
const edit = (over: CustomForm) => diffCustomFields(fields, base, { ...base, ...over });

describe("customForm", () => {
  it("turns stored values into editable ones", () => {
    expect(base).toEqual({
      text: "Hello", long_text: "a\nb", number: "1.5", money: { amount: "-0.05", currency: "EUR" }, date: "2026-12-24", datetime: "2026-12-25T01:30",
      boolean: true, select: "silver", multi_select: ["tin", "silver"], email: "a@b.co", url: "https://b.co", phone: "+94 1",
    });
  });
  it("shows a missing, inherited or wrongly shaped value as blank", () => {
    const f = { ...fields, defs: [def("text", { key: "constructor" }), def("money"), def("multi_select")] };
    expect(customForm(f, { money: "12", multi_select: "x" })).toEqual({ constructor: "", money: { amount: "", currency: "EUR" }, multi_select: [] });
  });
});

describe("diffCustomFields", () => {
  it("is empty when nothing changed, spaces and option order ignored", () => {
    expect(edit({})).toEqual({});
    expect(edit({ text: " Hello ", multi_select: ["silver", "tin"] })).toEqual({});
  });
  it("sends only the changed keys", () => {
    expect(edit({ text: "Bye", date: "2027-01-01" })).toEqual({ text: "Bye", date: "2027-01-01" });
    expect(edit({ number: "2", boolean: false, select: "gold", multi_select: ["tin"] })).toEqual({ number: 2, boolean: false, select: "gold", multi_select: ["tin"] });
  });
  it("clears with null", () => {
    expect(edit({ text: " ", number: "", money: { amount: "", currency: "EUR" }, date: "", datetime: "", select: "", multi_select: [] })).toEqual({
      text: null, number: null, money: null, date: null, datetime: null, select: null, multi_select: null,
    });
  });
  it("ignores another currency while the amount is blank", () => {
    const blank = customForm(fields, {});
    expect(diffCustomFields(fields, blank, { ...blank, money: { amount: "", currency: "JPY" } })).toEqual({});
  });
  it("ignores keys without a definition, such as a field archived while editing", () => {
    expect(diffCustomFields({ ...fields, defs: [def("text")] }, base, { ...base, date: "", text: "x" })).toEqual({ text: "x" });
  });
  it("reads money in the minor units of its currency", () => {
    expect(edit({ money: { amount: "1,234.5", currency: "EUR" } })).toEqual({ money: { amount: "123450", currency: "EUR" } });
    expect(edit({ money: { amount: "-12", currency: "JPY" } })).toEqual({ money: { amount: "-12", currency: "JPY" } });
  });
  it("reads a comma only as a thousands separator, in money and number fields", () => {
    expect(edit({ number: "1,250", money: { amount: "-1,250.50", currency: "EUR" } })).toEqual({ number: 1250, money: { amount: "-125050", currency: "EUR" } });
    expect(edit({ number: "12,50", money: { amount: "12,50", currency: "EUR" } })).toEqual({ number: "12,50", money: { amount: "invalid", currency: "EUR" } });
  });

  it("takes spaces only between thousands, in number fields too", () => {
    expect(edit({ number: "1 250" })).toEqual({ number: 1250 });
    expect(edit({ number: "12 50" })).toEqual({ number: "12 50" });
  });

  it("adopts a field restored into an open form once, so a later change by someone else is not overwritten", () => {
    const opened = adoptNewFields({ number: "10" }, {});
    expect(opened).toEqual({ number: "10" });
    // A teammate sets 20: the form keeps the 10 in both the typed values and the snapshot, so nothing is sent.
    expect(adoptNewFields({ number: "20" }, opened)).toBe(opened);
  });

  it("sends an unreadable value in a form the service rejects, never as another value", () => {
    const sent = edit({ number: "1,5", money: { amount: "9999999999999999", currency: "JPY" }, datetime: "12026-01-01T00:00" });
    const defs = fields.defs.map((d) => ({ ...d, archivedAt: null }));
    const r = buildCustomFieldsSchema(defs, { mode: "update", currencies: ["EUR", "JPY"] }).safeParse(sent);
    expect(r.error?.issues.map((i) => i.path[0]).sort()).toEqual(["datetime", "money", "number"]);
    expect(edit({ number: "9007199254740993" })).toEqual({ number: "9007199254740993" });
  });
});

describe("createCustomFields", () => {
  it("sends only filled fields, and an unticked required checkbox as No", () => {
    expect(createCustomFields(fields, {})).toEqual({});
    expect(createCustomFields({ ...fields, defs: [def("boolean", { required: true }), def("text", { required: true }), def("number")] }, { number: "0" })).toEqual({ boolean: false, number: 0 });
  });
  it("produces values the service accepts", () => {
    const active = { ...base, select: "gold", multi_select: ["tin"] };
    const defs = fields.defs.map((d) => ({ ...d, archivedAt: null }));
    const r = buildCustomFieldsSchema(defs, { mode: "create", currencies: ["EUR"] }).safeParse(createCustomFields(fields, active));
    expect(r.data).toEqual({ ...stored, select: "gold", multi_select: ["tin"], datetime: "2026-12-24T20:00:00.000Z" });
  });
});

describe("localToIso", () => {
  it("uses the offset of that day and rejects a time the clock change skips", () => {
    expect(localToIso("2026-07-01T12:00", "Europe/Paris")).toBe("2026-07-01T10:00:00.000Z");
    expect(localToIso("2026-12-01T12:00", "Europe/Paris")).toBe("2026-12-01T11:00:00.000Z");
    expect(localToIso("2026-03-08T02:30", "America/New_York")).toBeNull();
    expect(localToIso("2026-03-08T03:30", "America/New_York")).toBe("2026-03-08T07:30:00.000Z");
  });
});

describe("optionsFor", () => {
  it("offers active options, and archived ones only while the record holds them", () => {
    const d = def("select", { options: tiers });
    expect(optionsFor(d, []).map((o) => o.value)).toEqual(["gold", "tin"]);
    expect(optionsFor(d, ["silver"]).map((o) => o.value)).toEqual(["gold", "silver", "tin"]);
  });
});
