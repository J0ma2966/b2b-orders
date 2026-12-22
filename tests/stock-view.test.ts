import { describe, expect, it } from "vitest";
import { incomeQty, productStock, stockParts, stockText, type StockUnit } from "@/lib/stock-view";

const unit = (p: Partial<StockUnit>): StockUnit => ({
  id: "u",
  kind: "PIECE",
  customName: "",
  price: null,
  physical: 0,
  reserved: 0,
  baseUnitId: null,
  baseQty: null,
  isActive: true,
  lowStockThreshold: null,
  ...p,
});

describe("склад одним взглядом", () => {
  const piece = unit({ id: "p", physical: 300, reserved: 7, price: 5000 });
  const box = unit({ id: "b", kind: "BOX", baseUnitId: "p", baseQty: 24, price: 110000 });

  it("штуки раскладываются на коробки и остаток: 293 шт. → 12 кор. + 5 шт.", () => {
    expect(stockText(stockParts(piece, [piece, box]))).toBe("12 кор. + 5 шт.");
    expect(stockText(stockParts({ ...piece, physical: 48, reserved: 0 }, [piece, box]))).toBe("2 кор.");
    expect(stockText(stockParts({ ...piece, physical: 5, reserved: 0 }, [piece, box]))).toBe("5 шт.");
    expect(stockText(stockParts(piece, [piece]))).toBe("293 шт.");
  });

  it("сумма склада — физический остаток по цене; без своей цены — из цены коробки", () => {
    expect(productStock([piece, box]).value).toBe(300 * 5000);
    const noPiecePrice = { ...piece, price: null };
    expect(productStock([noPiecePrice, box]).value).toBe(Math.round((300 * 110000) / 24));
    expect(productStock([{ ...noPiecePrice }]).noPrice).toBe(true);
  });

  it("состояние: закончился, заканчивается, в порядке", () => {
    expect(productStock([{ ...piece, physical: 7 }]).state).toBe("empty");
    expect(productStock([{ ...piece, lowStockThreshold: 500 }]).state).toBe("low");
    expect(productStock([piece, box]).state).toBe("ok");
  });

  it("приход: коробки × количество в коробке + штуки", () => {
    expect(incomeQty(2, 5, 24)).toBe(53);
    expect(incomeQty(null, 7, null)).toBe(7);
    expect(incomeQty(1, null, null)).toBeNaN();
    expect(incomeQty(-1, 0, 24)).toBeNaN();
  });
});

describe("сумма показанного остатка", () => {
  it("коробки по цене коробки, штуки по цене штуки, без брони", () => {
    const base = { id: "b", baseUnitId: null, baseQty: null, kind: "PIECE", customName: "", price: 16000, physical: 200, reserved: 10, isActive: true, lowStockThreshold: null };
    const box = { id: "k", baseUnitId: "b", baseQty: 12, kind: "BOX", customName: "", price: 180000, physical: 0, reserved: 0, isActive: true, lowStockThreshold: null };
    // 190 шт. = 15 кор. + 10 шт. → 15 × 180 000 + 10 × 16 000
    expect(productStock([base, box] as never).availValue).toBe(15 * 180000 + 10 * 16000);
  });
});

describe("остаток построчно", () => {
  it("коробки, блоки и штуки от крупной к мелкой", () => {
    const base = { id: "b", baseUnitId: null, baseQty: null, kind: "PIECE", customName: "", price: 1000, physical: 200, reserved: 0, isActive: true, lowStockThreshold: null };
    const box = { id: "k", baseUnitId: "b", baseQty: 24, kind: "BOX", customName: "", price: 20000, physical: 0, reserved: 0, isActive: true, lowStockThreshold: null };
    const block = { id: "l", baseUnitId: "b", baseQty: 6, kind: "BLOCK", customName: "", price: null, physical: 0, reserved: 0, isActive: true, lowStockThreshold: null };
    const s = productStock([base, box, block] as never);
    // 200 = 8 × 24 + 1 × 6 + 2
    expect(s.rows[0].map((r) => r.qty)).toEqual([8, 1, 2]);
    expect(s.availValue).toBe(8 * 20000 + 6000 + 2000);
    expect(s.state).toBe("ok");
  });
});
