import { expect, it, vi } from "vitest";
import { ForbiddenError, NotFoundError } from "@orbit/core";
import { loadCompanyFilter, loadDealsPage } from "./load";

const row = vi.hoisted(() => ({
  id: "d", name: "Deal", amount: 1n, currency: "USD", stageName: "Lead", status: "open", companyId: null, companyName: null, personId: null, personName: null,
  ownerId: "u", expectedCloseDate: null, createdAt: new Date(0), archivedAt: null,
}));
vi.mock("@orbit/module-crm/service", () => ({
  listDeals: async (_: unknown, input: { cursor?: string }) => ({
    items: [{ ...row, tenantId: "t", lostReason: null, customFields: { secret: "x" }, canChange: true }],
    nextCursor: input.cursor ? null : "c",
  }),
}));
vi.mock("@orbit/module-org/service", () => ({}));
const getCompany = vi.hoisted(() => vi.fn());
vi.mock("@orbit/module-directory/service", () => ({ getCompany }));

it("drops a company filter the caller may not use, but never because the database failed", async () => {
  expect(await loadCompanyFilter({} as never, undefined)).toBeNull();
  getCompany.mockResolvedValueOnce({ id: "c", name: "Acme" });
  expect(await loadCompanyFilter({} as never, "c")).toMatchObject({ id: "c" });
  for (const e of [new NotFoundError("company"), new ForbiddenError("x")]) {
    getCompany.mockRejectedValueOnce(e);
    expect(await loadCompanyFilter({} as never, "c")).toBeNull();
  }
  getCompany.mockRejectedValueOnce(new Error("connection lost"));
  await expect(loadCompanyFilter({} as never, "c")).rejects.toThrow("connection lost");
});

it("sends the browser only the list's fields, on the first page and on Load more", async () => {
  const view = { owner: "any", status: "any", archived: false, sort: "created", dir: "desc" } as const;
  for (const cursor of [undefined, "c"]) {
    const page = await loadDealsPage({} as never, view, cursor);
    expect(page.items).toStrictEqual([row]);
  }
});
