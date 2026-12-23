import { describe, expect, it } from "vitest";
import { dealerMoney, dealerPrice, debtOwner, droppedShops, parseMarkup } from "@/lib/dealer-core";

describe("дилеры: чей долг и деньги дилера", () => {
  const m = { goods: 10_000_000, collected: 7_000_000, handed: 5_000_000 };
  it("долг магазина заводу — дилер должен собранное и не сданное", () => {
    expect(dealerMoney("FACTORY", m)).toEqual({ taken: 10_000_000, returned: 5_000_000, owes: 2_000_000 });
  });
  it("долг магазина дилеру — дилер должен за весь взятый товар", () => {
    expect(dealerMoney("DEALER", m)).toEqual({ taken: 10_000_000, returned: 5_000_000, owes: 5_000_000 });
  });
  it("не выбрано — как раньше, долг заводу", () => {
    expect(debtOwner(null)).toBe("FACTORY");
  });
  it("цена дилера = цена завода + наценка", () => {
    expect(dealerPrice(10_000, 15)).toBe(11_500);
    expect(parseMarkup("12,5 %")).toBe(12.5);
    expect(parseMarkup("-3")).toBeNull();
  });
  it("магазины, которые стали брать меньше половины прошлого месяца", () => {
    const rows = [
      { id: "a", now: 100, before: 1000 },
      { id: "b", now: 600, before: 1000 },
      { id: "c", now: 0, before: 300 },
      { id: "d", now: 50, before: 0 },
    ];
    expect(droppedShops(rows).map((r) => r.id)).toEqual(["a", "c"]);
  });
});
