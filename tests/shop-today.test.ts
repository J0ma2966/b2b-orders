import { describe, expect, it } from "vitest";
import { reorderDue } from "@/lib/shop-today-core";
import { nameKeys } from "@/lib/shop-catalog-keys";

const day = (n: number) => new Date(Date.UTC(2026, 11, 1) + n * 86_400_000);
const line = (productId: string, orderId: string, at: number, qty = 1, unitId = `${productId}-u`) => ({ productId, unitId, orderId, at: day(at), qty });

describe("reorderDue — «Пора заказать»", () => {
  it("напоминает, когда прошёл обычный промежуток", () => {
    const lines = [line("butter", "o1", 0, 5), line("butter", "o2", 7, 6), line("butter", "o3", 14, 4)];
    expect(reorderDue(lines, day(20))).toEqual([]);
    const [h] = reorderDue(lines, day(21));
    expect(h).toMatchObject({ productId: "butter", everyDays: 7, sinceDays: 7, lastQty: 4, orders: 3 });
  });

  it("один заказ — не повод напоминать", () => {
    expect(reorderDue([line("tea", "o1", 0)], day(30))).toEqual([]);
  });

  it("давно перестали брать — молчим", () => {
    const lines = [line("tea", "o1", 0), line("tea", "o2", 5)];
    expect(reorderDue(lines, day(5 + 5 * 4 + 8))).toEqual([]);
  });

  it("берёт единицу из последнего заказа с наибольшим количеством", () => {
    const lines = [line("rice", "o1", 0, 2, "box"), line("rice", "o2", 10, 3, "piece"), line("rice", "o2", 10, 1, "box")];
    expect(reorderDue(lines, day(20))[0]).toMatchObject({ unitId: "piece", lastQty: 3 });
  });

  it("сначала самые «просроченные»", () => {
    const lines = [line("a", "o1", 0), line("a", "o2", 10), line("b", "o3", 0), line("b", "o4", 8)];
    expect(reorderDue(lines, day(20)).map((h) => h.productId)).toEqual(["b", "a"]);
  });
});

describe("nameKeys — «Сравнить у других поставщиков»", () => {
  it("берёт первые два слова без цифр и единиц", () => {
    expect(nameKeys("Чай зелёный №95 100 г")).toEqual(["чай", "зелёный"]);
    expect(nameKeys("Масло «Сливочное» 72,5% 200 г")).toEqual(["масло", "сливочное"]);
  });
});
