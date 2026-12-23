import { describe, expect, it } from "vitest";
import { periodRange, salesSeries } from "@/lib/report-core";

describe("график продаж", () => {
  const now = new Date("2026-12-21T07:00:00Z");
  it("месяц — по дням, пустые дни нулём, день по Ташкенту", () => {
    const r = periodRange("month", now);
    const s = salesSeries(
      [
        { at: new Date("2026-12-03T20:30:00Z"), value: 100 }, // 4 декабря 01:30 по Ташкенту
        { at: new Date("2026-12-04T05:00:00Z"), value: 50 },
      ],
      r.from,
      r.to,
    );
    expect(s.unit).toBe("day");
    expect(s.points).toHaveLength(31);
    expect(s.points.find((p) => p.label === "04.12")?.value).toBe(150);
    expect(s.points.find((p) => p.label === "03.12")?.value).toBe(0);
  });
  it("год — по месяцам", () => {
    const r = periodRange("year", now);
    const s = salesSeries([{ at: new Date("2026-05-10T10:00:00Z"), value: 7 }], r.from, r.to);
    expect(s.unit).toBe("month");
    expect(s.points).toHaveLength(12);
    expect(s.points[4]).toMatchObject({ label: "05.2026", value: 7 });
  });
});
