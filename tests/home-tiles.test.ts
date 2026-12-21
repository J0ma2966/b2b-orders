import { describe, expect, it } from "vitest";
import { ALL_TILES, tileBadges, tileGroups } from "@/app/supplier/tiles";

const zero = { placed: 0, problems: 0, cancelRequests: 0, overdueDebts: 0, ready: 0, myDeliveries: 0, replacements: 0, lowStock: 0, overdueCommission: 0 };
const later = new Date("2027-03-01T00:00:00Z");
const hrefs = (mode: Parameters<typeof tileGroups>[0]) => tileGroups(mode).flatMap((g) => g.tiles.map((t) => t.href));

describe("плитки главной", () => {
  it("как на наброске: 5 групп, 25 плиток", () => {
    expect(tileGroups("DEALERS").map((g) => g.tiles.length)).toEqual([5, 6, 6, 5, 3]);
  });
  it("каждая плитка — свой адрес", () => {
    expect(new Set(ALL_TILES.map((t) => t.href)).size).toBe(ALL_TILES.length);
  });
  it("значки: новые и ответы магазинов — красные, замены — жёлтые", () => {
    const b = tileBadges({ ...zero, placed: 3, problems: 1, cancelRequests: 1, ready: 2, replacements: 4 }, later);
    expect(b["/supplier/orders?status=new"]).toEqual({ tone: "red", n: 3 });
    expect(b["/supplier/orders?status=problems"]).toEqual({ tone: "red", n: 2 });
    expect(b["/supplier/replacements?status=NEW"]).toEqual({ tone: "amber", n: 4 });
  });
  it("без дел значков нет; новые плитки — «новое» до февраля", () => {
    expect(tileBadges(zero, later)).toEqual({});
    expect(tileBadges(zero, new Date("2026-12-21T00:00:00Z"))["/supplier/act"]).toEqual({ tone: "green", text: "новое" });
  });
  it("просроченные долги — красный на «Долги магазинов», мало товара — жёлтый на «Остатки»", () => {
    expect(tileBadges({ ...zero, overdueDebts: 2, lowStock: 4 }, later)).toMatchObject({
      "/supplier/shops?status=debt": { tone: "red", n: 2 },
      "/supplier/catalog?stock=all": { tone: "amber", n: 4 },
    });
  });
  it("плитки по ответу «Как вы продаёте?»", () => {
    expect(hrefs("SELF")).not.toContain("/supplier/team?only=couriers");
    expect(hrefs("SELF")).toContain("/supplier/delivery");
    expect(hrefs("SELF")).not.toContain("/supplier/orders?status=today");
    expect(hrefs("SELF")).not.toContain("/supplier/cash");
    expect(hrefs("COURIERS")).toContain("/supplier/cash");
    expect(hrefs("COURIERS")).not.toContain("/supplier/dealers");
    expect(hrefs("DEALERS")).toContain("/supplier/dealers");
    expect(hrefs(null)).not.toContain("/supplier/dealers");
    expect(tileGroups("COURIERS", ["/supplier/map"]).flatMap((g) => g.tiles.map((t) => t.href))).not.toContain("/supplier/map");
  });
});
