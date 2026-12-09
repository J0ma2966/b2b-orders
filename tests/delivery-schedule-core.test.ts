import { describe, expect, it } from "vitest";
import { courierForDay, daysForText, deriveTerritory, findConflicts, matchTerritory, normDays } from "@/lib/delivery-schedule-core";
import { WEEKDAY_SHORT } from "@/lib/order-core";

describe("расписание доставки: чистая логика", () => {
  it("дни района — объединение дней доставщиков, все семь = каждый день", () => {
    expect(normDays([3, 1, 1, 9, 0])).toEqual([1, 3]);
    expect(deriveTerritory([])).toEqual({ weekdays: [], courierId: null });
    expect(deriveTerritory([{ territoryId: "t", courierId: "a", weekdays: [1, 4] }, { territoryId: "t", courierId: "b", weekdays: [2] }])).toEqual({ weekdays: [1, 2, 4], courierId: "a" });
    expect(deriveTerritory([{ territoryId: "t", courierId: "a", weekdays: [1, 2, 3] }, { territoryId: "t", courierId: "b", weekdays: [4, 5, 6, 7] }])).toEqual({ weekdays: [], courierId: "b" });
    // Закреплены, но дни не отмечены — каждый день, основной — кто раньше закреплён
    expect(deriveTerritory([{ territoryId: "t", courierId: "a", weekdays: [], createdAt: new Date(2) }, { territoryId: "t", courierId: "b", weekdays: [], createdAt: new Date(1) }])).toEqual({ weekdays: [], courierId: "b" });
  });

  it("один день района — у одного доставщика", () => {
    expect(findConflicts([{ territoryId: "t", courierId: "a", weekdays: [1, 2] }, { territoryId: "t", courierId: "b", weekdays: [3] }])).toEqual([]);
    expect(findConflicts([{ territoryId: "t", courierId: "a", weekdays: [1, 2] }, { territoryId: "u", courierId: "b", weekdays: [1] }])).toEqual([]);
    expect(findConflicts([{ territoryId: "t", courierId: "a", weekdays: [1, 2] }, { territoryId: "t", courierId: "b", weekdays: [2] }])).toEqual([{ territoryId: "t", weekday: 2, courierIds: ["a", "b"] }]);
  });

  it("доставщик на день: чей день, иначе основной", () => {
    const rows = [
      { territoryId: "t", courierId: "a", weekdays: [1, 4] },
      { territoryId: "t", courierId: "b", weekdays: [2] },
    ];
    expect(courierForDay(rows, 2)).toBe("b");
    expect(courierForDay(rows, 4)).toBe("a");
    expect(courierForDay(rows, 7)).toBe("a");
    expect(courierForDay(rows, null)).toBe("a");
  });

  it("самая точная территория и текст дней", () => {
    const byId = new Map([
      ["r", { id: "r", parentId: null, name: "Регион", type: "REGION" }],
      ["c", { id: "c", parentId: "r", name: "Город", type: "CITY" }],
      ["d", { id: "d", parentId: "c", name: "Район", type: "DISTRICT" }],
    ]);
    expect(matchTerritory("d", new Map([["c", [1]], ["d", [2]]]), byId)).toEqual({ territoryId: "d", value: [2] });
    expect(matchTerritory("d", new Map([["r", [5]]]), byId)).toEqual({ territoryId: "r", value: [5] });
    expect(matchTerritory("d", new Map(), byId)).toBeNull();
    expect(daysForText([1, 4], WEEKDAY_SHORT)).toBe("Пн · Чт");
    expect(daysForText([], WEEKDAY_SHORT)).toBe("Каждый день");
  });
});
