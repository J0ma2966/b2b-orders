import { describe, expect, it } from "vitest";
import { UZ_TERRITORIES } from "@/lib/i18n/territories";
import { REGIONS } from "../prisma/territories";
import { translate } from "@/lib/i18n/core";

describe("справочник территорий", () => {
  it("14 регионов, в каждом есть районы, названия в регионе не повторяются", () => {
    expect(UZ_TERRITORIES).toHaveLength(14);
    for (const r of UZ_TERRITORIES) {
      expect(r.districts.length, r.name[0]).toBeGreaterThanOrEqual(8);
      const names = [...r.cities, ...r.districts].map((x) => x[0]);
      expect(new Set(names).size, r.name[0]).toBe(names.length);
    }
  });

  it("Хорезм и Фергана — все районы", () => {
    const xorazm = UZ_TERRITORIES.find((r) => r.name[1] === "Xorazm viloyati")!;
    const fargona = UZ_TERRITORIES.find((r) => r.name[1] === "Fargʻona viloyati")!;
    expect(xorazm.districts).toHaveLength(11);
    expect(fargona.districts).toHaveLength(15);
  });

  it("каждое название переводится на узбекский", () => {
    for (const r of REGIONS) for (const n of [r.name, ...r.cities, ...(r.districts ?? [])]) expect(translate("uz", n), n).not.toMatch(/[А-Яа-яЁё]/);
  });
});
