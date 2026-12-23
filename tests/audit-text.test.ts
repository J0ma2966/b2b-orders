import { describe, expect, it } from "vitest";
import { auditLines, auditTitle } from "@/lib/audit-text";

describe("журнал действий словами", () => {
  it("действия — понятными словами, без кодов", () => {
    expect(auditTitle("minorder.create", "MinOrderLimit")).toBe("Новая минимальная сумма заказа");
    expect(auditTitle("stock.income", "ProductUnit")).toBe("Приход товара");
    expect(auditTitle("update", "Product")).toBe("Изменение товара");
    expect(auditTitle("status.accept", "Order")).toBe("Статус заказа");
    expect(auditTitle("something.new", "Unknown")).toBe("Изменение");
  });
  it("изменения: подписи полей, числа с пробелами, без JSON и id", () => {
    expect(auditLines([{ field: "physicalQty", old: 185, new: 1214 }])).toEqual([{ label: "Остаток", old: "185", new: "1\u00a0214" }]);
    // «0.4» → 0.4 — не изменение
    expect(auditLines([{ field: "weightKg", old: "0.4", new: 0.4 }])).toEqual([]);
    expect(auditLines([{ field: "salesMode", old: null, new: "COURIERS" }])).toEqual([{ label: "Как продаёте", old: "—", new: "Через доставщиков" }]);
    expect(auditLines([{ field: "limit", old: null, new: { name: "Город", amount: 300000, territoryIds: ["cmxx70kzy0002qn7dbjrfz1q1"] } }])).toEqual([{ label: "Минимальная сумма", old: "—", new: "Город: 300\u00a0000" }]);
    expect(auditLines([{ field: "courierId", old: "a", new: "b" }])).toEqual([]);
    expect(auditLines([{ field: "territories", old: [1], new: [2] }])).toEqual([]);
    expect(auditLines([{ field: "name", old: "cmxx70kzy0002qn7dbjrfz1q1", new: "x" }])).toEqual([{ label: "Название", changed: true }]);
  });
});
