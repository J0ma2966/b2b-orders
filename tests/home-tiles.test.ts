import { describe, expect, it } from "vitest";
import { tileBadges } from "@/app/supplier/tiles";

const zero = { placed: 0, problems: 0, cancelRequests: 0, overdueDebts: 0, ready: 0, myDeliveries: 0, replacements: 0, lowStock: 0, overdueCommission: 0 };
const later = new Date("2027-03-01T00:00:00Z");

describe("значки на плитках главной", () => {
  it("проблемы заказов — красный, иначе новые — жёлтый", () => {
    expect(tileBadges({ ...zero, placed: 3, problems: 1 }, later)["/supplier/orders"]).toEqual({ tone: "red", n: 1 });
    expect(tileBadges({ ...zero, placed: 3 }, later)["/supplier/orders"]).toEqual({ tone: "amber", n: 3 });
  });
  it("без дел значков нет; новые разделы — «новое» до февраля", () => {
    expect(tileBadges(zero, later)).toEqual({});
    expect(tileBadges(zero, new Date("2026-12-21T00:00:00Z"))["/supplier/income"]).toEqual({ tone: "green", text: "новое" });
  });
  it("просроченные долги — красный на «Магазины и долги»", () => {
    expect(tileBadges({ ...zero, overdueDebts: 2, lowStock: 4 }, later)).toMatchObject({ "/supplier/shops": { tone: "red", n: 2 }, "/supplier/catalog": { tone: "amber", n: 4 } });
  });
});
