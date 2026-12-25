import { describe, expect, it } from "vitest";
import { buildCustomFieldsSchema, toFieldKey, type FieldDefinitionLike } from "../src/custom-fields";
import { sameLabel } from "../src/custom-fields/definitions";

describe("toFieldKey", () => {
  it("slugs a label to lower snake case", () => {
    expect(toFieldKey("Account tier", [])).toBe("account_tier");
    expect(toFieldKey("  Contract-end  Date! ", [])).toBe("contract_end_date");
    expect(toFieldKey("Café Größe", [])).toBe("cafe_gro_e");
  });

  it("never starts with a digit and never is empty", () => {
    expect(toFieldKey("2nd phone", [])).toBe("f_2nd_phone");
    expect(toFieldKey("!!!", [])).toBe("field");
    expect(toFieldKey("日本", [])).toBe("field");
  });

  it("caps length at 50", () => {
    expect(toFieldKey("a".repeat(80), [])).toHaveLength(50);
  });

  it("adds a numeric suffix on collision", () => {
    expect(toFieldKey("Tier", ["tier"])).toBe("tier_2");
    expect(toFieldKey("Tier", ["tier", "tier_2"])).toBe("tier_3");
    expect(toFieldKey("a".repeat(80), ["a".repeat(50)])).toBe(`${"a".repeat(48)}_2`);
  });
});

const def = (key: string, type: FieldDefinitionLike["type"], extra: Partial<FieldDefinitionLike> = {}): FieldDefinitionLike => ({
  key,
  type,
  required: false,
  options: null,
  archivedAt: null,
  ...extra,
});

const select = (key: string, type: "select" | "multi_select" = "select", extra: Partial<FieldDefinitionLike> = {}) =>
  def(key, type, {
    options: {
      options: [
        { value: "gold", label: "Gold" },
        { value: "silver", label: "Silver" },
        { value: "bronze", label: "Bronze", archived: true },
      ],
    },
    ...extra,
  });

const DEFS: FieldDefinitionLike[] = [
  def("t", "text"),
  def("lt", "long_text"),
  def("n", "number", { options: { min: 0, max: 10 } }),
  def("n2", "number"),
  def("m", "money"),
  def("d", "date"),
  def("dt", "datetime"),
  def("b", "boolean"),
  select("s"),
  select("ms", "multi_select"),
  def("e", "email"),
  def("u", "url"),
  def("p", "phone"),
  def("old", "text", { archivedAt: new Date() }),
];

const parse = (input: unknown, mode: "create" | "update" = "create", extra: { current?: Record<string, unknown>; defs?: FieldDefinitionLike[] } = {}) =>
  buildCustomFieldsSchema(extra.defs ?? DEFS, { mode, currencies: ["USD", "EUR"], current: extra.current }).safeParse(input);
const ok = (input: unknown, mode: "create" | "update" = "create") => {
  const r = parse(input, mode);
  if (!r.success) throw new Error(JSON.stringify(r.error.issues));
  return r.data;
};
const errPaths = (input: unknown, mode: "create" | "update" = "create", extra = {}) => {
  const r = parse(input, mode, extra);
  return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
};

describe("sameLabel", () => {
  it("treats composed and decomposed letters as one", () => {
    expect(sameLabel("R\u00e9gion", "Re\u0301gion")).toBe(true);
    expect(sameLabel("R\u00e9gion", "Region")).toBe(false);
  });
  it("treats repeated inner spaces as one", () => {
    expect(sameLabel("Account tier", " account   TIER ")).toBe(true);
    expect(sameLabel("Account tier", "Accounttier")).toBe(false);
  });
});

describe("buildCustomFieldsSchema", () => {
  it("accepts a valid value for every type and normalizes", () => {
    expect(
      ok({
        t: "  hi ",
        lt: "x".repeat(10_000),
        n: 2.5,
        n2: -1e9,
        m: { amount: "-00125", currency: "EUR" },
        d: "2024-02-29",
        dt: "2024-02-01T10:00:00+05:00",
        b: false,
        s: "gold",
        ms: ["silver", "gold"],
        e: " Ann@Acme.COM ",
        u: "https://acme.com/x",
        p: "+1 (555) 010-2000",
      }),
    ).toEqual({
      t: "hi",
      lt: "x".repeat(10_000),
      n: 2.5,
      n2: -1e9,
      m: { amount: "-125", currency: "EUR" },
      d: "2024-02-29",
      dt: "2024-02-01T10:00:00+05:00",
      b: false,
      s: "gold",
      ms: ["silver", "gold"],
      e: "ann@acme.com",
      u: "https://acme.com/x",
      p: "+1 (555) 010-2000",
    });
  });

  it("rejects wrong shapes per type on the field path", () => {
    const bad: Record<string, unknown> = {
      t: "x".repeat(1001),
      lt: "x".repeat(10_001),
      n: 11,
      n2: Number.POSITIVE_INFINITY,
      m: { amount: "1.5", currency: "USD" },
      d: "2024-02-30",
      dt: "2024-02-01T10:00:00",
      b: "yes",
      s: "platinum",
      ms: ["gold", "gold"],
      e: "nope",
      u: "ftp://acme.com",
      p: "call me",
    };
    for (const [k, v] of Object.entries(bad)) expect(errPaths({ [k]: v })[0], k).toMatch(new RegExp(`^${k}(\\.|$)`));
  });

  it("money: currency must be enabled for the tenant, amount an integer string of at most 18 digits", () => {
    expect(errPaths({ m: { amount: "100", currency: "GBP" } })).toEqual(["m.currency"]);
    expect(errPaths({ m: { amount: "1".repeat(19), currency: "USD" } })).toEqual(["m.amount"]);
    expect(errPaths({ m: { amount: 100, currency: "USD" } })).toEqual(["m.amount"]);
    expect(errPaths({ m: { amount: "1", currency: "USD", extra: 1 } })).toEqual(["m"]);
  });

  it("number: min below the range is rejected", () => {
    expect(errPaths({ n: -1 })).toEqual(["n"]);
    expect(ok({ n: 0 })).toEqual({ n: 0 });
  });

  it("select: archived options cannot be chosen", () => {
    expect(errPaths({ s: "bronze" })).toEqual(["s"]);
    expect(errPaths({ ms: ["gold", "bronze"] })).toEqual(["ms.1"]);
  });

  it("multi_select: at most 50 values", () => {
    const many = Array.from({ length: 51 }, (_, i) => `v${i}`);
    const defs = [def("ms", "multi_select", { options: { options: many.map((v) => ({ value: v, label: v })) } })];
    expect(errPaths({ ms: many }, "create", { defs })).toEqual(["ms"]);
    expect(errPaths({ ms: many.slice(0, 50) }, "create", { defs })).toEqual([]);
  });

  it("rejects unknown keys", () => {
    expect(errPaths({ nope: 1 })).toEqual(["nope"]);
  });

  it("null clears; blank text and empty multi-select become null", () => {
    expect(ok({ t: null, e: "  ", ms: [] }, "update")).toEqual({ t: null, e: null, ms: null });
  });

  it("required: enforced on create, and on update only when the key is sent", () => {
    const defs = [def("r", "text", { required: true }), def("o", "text")];
    expect(errPaths({}, "create", { defs })).toEqual(["r"]);
    expect(errPaths({ r: "  " }, "create", { defs })).toEqual(["r"]);
    expect(errPaths({ o: "x" }, "update", { defs })).toEqual([]);
    expect(errPaths({ r: null }, "update", { defs })).toEqual(["r"]);
    // archived required fields are not enforced
    expect(errPaths({}, "create", { defs: [def("r", "text", { required: true, archivedAt: new Date() })] })).toEqual([]);
  });

  it("url: only http(s)", () => {
    for (const u of ["javascript:alert(1)", "JAVASCRIPT:alert(1)", "data:text/html,x", "ftp://a.com"]) expect(errPaths({ u }), u).toEqual(["u"]);
  });

  it("__proto__ and constructor keys cannot pollute or bypass required", () => {
    // zod drops an own "__proto__" key from records: nothing is stored and no prototype changes
    const p = parse(JSON.parse('{"__proto__": {"polluted": 1}, "t": "x"}'));
    expect(p.success && p.data).toEqual({ t: "x" });
    expect(p.success && Object.getPrototypeOf(p.data)).toBe(Object.prototype);
    expect(errPaths({ constructor: "x" })).toEqual(["constructor"]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    // a field whose key is "constructor" must still be enforced as required
    const defs = [def("constructor", "text", { required: true })];
    expect(errPaths({}, "create", { defs })).toEqual(["constructor"]);
    expect(errPaths({ constructor: null }, "update", { defs })).toEqual(["constructor"]);
    const r = parse({ constructor: "ok" }, "create", { defs });
    expect(r.success && Object.hasOwn(r.data, "constructor") && r.data.constructor).toBe("ok");
  });

  it("multi_select: a stored archived option may stay while others change, but not come back", () => {
    const current = { ms: ["gold", "bronze"] };
    const r = parse({ ms: ["silver", "bronze"] }, "update", { current });
    expect(r.success && r.data).toEqual({ ms: ["silver", "bronze"] });
    expect(errPaths({ ms: ["gold", "bronze"] }, "update", { current: { ms: ["gold"] } })).toEqual(["ms.1"]);
    expect(errPaths({ ms: ["bronze"] })).toEqual(["ms.0"]);
  });

  it("archived fields: a new value is rejected, resending the stored value keeps it", () => {
    expect(errPaths({ old: "x" })).toEqual(["old"]);
    expect(errPaths({ old: "y" }, "update", { current: { old: "x" } })).toEqual(["old"]);
    expect(errPaths({ old: null }, "update", { current: { old: "x" } })).toEqual(["old"]);
    const r = parse({ old: "x", t: "a" }, "update", { current: { old: "x" } });
    expect(r.success && r.data).toEqual({ t: "a" });
  });
});

describe("NUL characters", () => {
  const options = { options: [{ value: "gold", label: "Gold" }] };
  it.each([
    ["text", "a\u0000b"],
    ["long_text", "a\u0000b"],
    ["email", "a\u0000b@x.com"],
    ["url", "https://x.com/a\u0000b"],
    ["phone", "1\u00002"],
    ["select", "go\u0000ld"],
    ["multi_select", ["go\u0000ld"]],
  ] as const)("rejects a %s value with one", (type, value) => {
    const schema = buildCustomFieldsSchema([def("f", type, { options })], { mode: "create", currencies: [] });
    const r = schema.safeParse({ f: value });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0]!.path[0]).toBe("f");
  });
});
