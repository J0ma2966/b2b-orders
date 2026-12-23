import { describe, expect, it } from "vitest";
import { cashByDay, reconcile } from "@/lib/finance-core";

const d = (s: string) => new Date(`${s}T10:00:00Z`);

describe("акт сверки", () => {
  it("сальдо на начало — всё до периода, за период — начислено и оплачено", () => {
    const r = reconcile(
      [
        { amount: 1000, occurredAt: d("2026-11-20") },
        { amount: -400, occurredAt: d("2026-11-25") },
        { amount: 500, occurredAt: d("2026-12-03") },
        { amount: -700, occurredAt: d("2026-12-10") },
        { amount: 300, occurredAt: d("2027-01-02") },
      ],
      new Date("2026-12-01T00:00:00Z"),
      new Date("2027-01-01T00:00:00Z"),
    );
    expect(r).toMatchObject({ opening: 600, charged: 500, paid: 700, closing: 400 });
    expect(r.rows.map((x) => x.balance)).toEqual([1100, 400]);
  });

  it("оплата, проведённая задним числом, встаёт в свой день", () => {
    const r = reconcile([{ amount: 1000, occurredAt: d("2026-12-05") }, { amount: -1000, occurredAt: d("2026-12-02") }], new Date("2026-12-01"), new Date("2026-12-31"));
    expect(r.rows.map((x) => x.balance)).toEqual([-1000, 0]);
  });
});

describe("касса доставщика по дням", () => {
  it("осталось считается назад от текущего остатка", () => {
    const rows = cashByDay(["2026-12-21", "2026-12-20", "2026-12-19"], new Map([["2026-12-21", 300], ["2026-12-20", 500]]), new Map([["2026-12-20", 400]]), 900);
    expect(rows).toEqual([
      { day: "2026-12-21", took: 300, handed: 0, left: 900 },
      { day: "2026-12-20", took: 500, handed: 400, left: 600 },
      { day: "2026-12-19", took: 0, handed: 0, left: 500 },
    ]);
  });
});
