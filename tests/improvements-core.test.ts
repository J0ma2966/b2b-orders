import { describe, expect, it } from "vitest";
import { creditLeft, debtAging, requiredPayment } from "@/lib/finance-core";
import { deliveryDateOptions, distanceKm, isoWeekday, pathKm, planRoute, shortestOrder, tashkentDay, yandexRouteUrl } from "@/lib/order-core";
import { buildXlsx, readXlsx, zip } from "@/lib/xlsx";
import { parseImportTable } from "@/lib/catalog-import-core";
import { countBySection, mergeMax, sectionOf, seenLinks, withOverflow } from "@/lib/nav-badges-core";
import { formatSku } from "@/lib/sku-core";

describe("оплата при получении (Л1)", () => {
  it("без кредита — вся сумма, с учётом переплаты", () => {
    expect(requiredPayment({ creditAllowed: false, creditLimit: null }, 0, 100_000)).toBe(100_000);
    expect(requiredPayment({ creditAllowed: false, creditLimit: null }, -30_000, 100_000)).toBe(70_000);
  });
  it("прежний долг без кредита не требуется гасить, но расти он не может", () => {
    expect(requiredPayment({ creditAllowed: false, creditLimit: null }, 50_000, 100_000)).toBe(100_000);
  });
  it("кредит с лимитом: платить только то, что выше лимита", () => {
    expect(requiredPayment({ creditAllowed: true, creditLimit: 500_000 }, 450_000, 100_000)).toBe(50_000);
    expect(requiredPayment({ creditAllowed: true, creditLimit: 500_000 }, 100_000, 100_000)).toBe(0);
    expect(requiredPayment({ creditAllowed: true, creditLimit: null }, 900_000, 100_000)).toBe(0);
  });
  it("просрочка закрывает кредит", () => {
    expect(requiredPayment({ creditAllowed: true, creditLimit: 500_000, overdue: true }, 100_000, 80_000)).toBe(80_000);
    expect(creditLeft({ creditAllowed: true, creditLimit: 500_000, overdue: true }, 100_000)).toBe(0);
  });
  it("остаток кредита", () => {
    expect(creditLeft({ creditAllowed: true, creditLimit: 500_000 }, 120_000)).toBe(380_000);
    expect(creditLeft({ creditAllowed: true, creditLimit: null }, 120_000)).toBeNull();
    expect(creditLeft({ creditAllowed: false, creditLimit: null }, 0)).toBe(0);
  });
});

describe("срок оплаты долга (Л3)", () => {
  const now = new Date("2026-10-21T10:00:00Z");
  const day = (n: number) => new Date(now.getTime() - n * 86_400_000);
  it("долг из свежих начислений ещё не просрочен", () => {
    const a = debtAging(70_000, [{ amount: 50_000, at: day(10) }, { amount: 70_000, at: day(3) }], 7, now)!;
    expect(a.overdueAmount).toBe(0);
    expect(a.dueDate.getTime()).toBe(day(3).getTime() + 7 * 86_400_000);
  });
  it("непогашенная часть старого начисления просрочена", () => {
    const a = debtAging(100_000, [{ amount: 50_000, at: day(10) }, { amount: 70_000, at: day(3) }], 7, now)!;
    expect(a.overdueAmount).toBe(30_000);
    expect(a.overdueDays).toBe(3);
  });
  it("без срока и без долга — нет данных", () => {
    expect(debtAging(100, [{ amount: 100, at: day(1) }], null, now)).toBeNull();
    expect(debtAging(0, [], 7, now)).toBeNull();
  });
});

describe("даты доставки (П5)", () => {
  it("до часа приёма — со следующего дня, после — через день", () => {
    const morning = new Date("2026-10-21T05:00:00Z"); // 10:00 в Ташкенте, среда
    const evening = new Date("2026-10-21T12:00:00Z"); // 17:00
    expect(deliveryDateOptions(morning, { cutoffHour: 16, weekdays: [] })[0]).toEqual(tashkentDay(morning, 1));
    expect(deliveryDateOptions(evening, { cutoffHour: 16, weekdays: [] })[0]).toEqual(tashkentDay(evening, 2));
    expect(deliveryDateOptions(evening, { cutoffHour: null, weekdays: [] })[0]).toEqual(tashkentDay(evening, 0));
  });
  it("только дни доставки района", () => {
    const now = new Date("2026-10-21T05:00:00Z");
    const days = deliveryDateOptions(now, { cutoffHour: 16, weekdays: [1, 4] });
    expect(days.every((d) => [1, 4].includes(isoWeekday(d)))).toBe(true);
    expect(isoWeekday(days[0])).toBe(4); // четверг
  });
  it("полночь по Ташкенту", () => {
    expect(tashkentDay(new Date("2026-10-21T20:00:00Z")).toISOString().slice(0, 10)).toBe("2026-10-22");
  });
});

describe("Д2: маршрут дня", () => {
  const stop = (id: string, lat: number | null, routeOrder: number | null = null) => ({ id, deliveryLat: lat, deliveryLng: lat === null ? null : 69, routeOrder });
  it("ближайшая точка за ближайшей от склада, без координат — в конце", () => {
    const r = planRoute([stop("far", 41.3), stop("none", null), stop("near", 41.1), stop("mid", 41.2)], { lat: 41, lng: 69 });
    expect(r.map((s) => s.id)).toEqual(["near", "mid", "far", "none"]);
  });
  it("ручной порядок первым, остальные продолжают от последней ручной точки", () => {
    const r = planRoute([stop("a", 41.1), stop("b", 41.3, 1), stop("c", 41.2), stop("d", 41.38)], { lat: 41, lng: 69 });
    expect(r.map((s) => s.id)).toEqual(["b", "d", "c", "a"]);
  });
  it("кратчайший путь, а не «ближайшая следующая»: не бросает точку позади", () => {
    // склад в центре; ближайшая — чуть левее, остальные цепочкой вправо.
    // «Ближайший сосед» идёт влево, потом через весь путь вправо; кратчайший — сначала влево до конца
    const start = { lat: 41, lng: 69 };
    const pts = [69.01, 69.03, 69.05, 69.07, 68.988].map((lng, i) => ({ id: String(i), deliveryLat: 41, deliveryLng: lng, routeOrder: null }));
    const r = planRoute(pts, start);
    expect(r.map((s) => s.id)).toEqual(["4", "0", "1", "2", "3"]);
  });
  const rnd = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const len = (pts: { lat: number; lng: number }[], o: number[], start: { lat: number; lng: number }) => o.reduce((s, i, k) => s + distanceKm(k ? pts[o[k - 1]] : start, pts[i]), 0);
  it("до 11 точек — точно самый короткий (сверка с полным перебором)", () => {
    const r = rnd(7);
    const perms = (a: number[]): number[][] => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));
    for (let t = 0; t < 5; t++) {
      const pts = Array.from({ length: 7 }, () => ({ lat: 41.2 + r() * 0.2, lng: 69.1 + r() * 0.3 }));
      const start = { lat: 41.3, lng: 69.25 };
      const best = Math.min(...perms([0, 1, 2, 3, 4, 5, 6]).map((o) => len(pts, o, start)));
      expect(len(pts, shortestOrder(pts, start), start)).toBeCloseTo(best, 6);
    }
  });
  it("много точек — путь не длиннее «ближайшего соседа» и считается быстро", () => {
    const r = rnd(42);
    const pts = Array.from({ length: 40 }, () => ({ lat: 41.2 + r() * 0.2, lng: 69.1 + r() * 0.3 }));
    const start = { lat: 41.3, lng: 69.25 };
    const t0 = Date.now();
    const o = shortestOrder(pts, start);
    expect(Date.now() - t0).toBeLessThan(2000);
    expect([...o].sort((a, b) => a - b)).toEqual(pts.map((_, i) => i));
    const left = new Set(pts.map((_, i) => i));
    const greedy: number[] = [];
    let at = start;
    while (left.size) {
      const i = [...left].sort((a, b) => distanceKm(at, pts[a]) - distanceKm(at, pts[b]))[0];
      greedy.push(i); left.delete(i); at = pts[i];
    }
    expect(len(pts, o, start)).toBeLessThanOrEqual(len(pts, greedy, start));
  });
  it("длина пути по точкам", () => {
    expect(pathKm([stop("a", 41.1), stop("x", null), stop("b", 41.2)], { lat: 41, lng: 69 })).toBeCloseTo(distanceKm({ lat: 41, lng: 69 }, { lat: 41.2, lng: 69 }), 6);
  });
  it("ссылка на весь маршрут в Яндекс Картах", () => {
    expect(yandexRouteUrl([stop("a", 41.1), stop("x", null), stop("b", 41.2)])).toBe("https://yandex.ru/maps/?rtext=~41.1,69~41.2,69&rtt=auto");
    expect(yandexRouteUrl([stop("x", null)])).toBeNull();
  });
});

describe("П7: Excel", () => {
  it("записанный файл читается обратно: строки, числа, спецсимволы", () => {
    const buf = buildXlsx([{ name: "Заказы/2026", rows: [["№", "Магазин", "Сумма"], [1, "«Ромашка» & <Ко>", 12500.5], [2, null, 100]] }]);
    expect(readXlsx(buf)).toEqual([["№", "Магазин", "Сумма"], [1, "«Ромашка» & <Ко>", 12500.5], [2, null, 100]]);
  });
  it("ссылки на далёкие столбцы и строки не раздувают таблицу (файл из нескольких байт не занимает сервер)", () => {
    const book = (sheet: string) =>
      zip([
        ["xl/workbook.xml", Buffer.from('<workbook><sheets><sheet name="1" sheetId="1" r:id="rId1"/></sheets></workbook>')],
        ["xl/_rels/workbook.xml.rels", Buffer.from('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')],
        ["xl/worksheets/sheet1.xml", Buffer.from(`<worksheet><sheetData>${sheet}</sheetData></worksheet>`)],
      ]);
    const started = Date.now();
    const far = readXlsx(book('<row r="1"><c r="A1" t="inlineStr"><is><t>Чай</t></is></c><c r="FXSHRXW1" t="inlineStr"><is><t>x</t></is></c></row>'));
    expect(far).toEqual([["Чай"]]);
    expect(() => readXlsx(book('<row r="2000000000"><c r="A2000000000"><v>1</v></c></row>'))).toThrow("загрузите его частями");
    expect(Date.now() - started).toBeLessThan(2000);
  });
  it("не-Excel файл — понятная ошибка", () => {
    expect(() => readXlsx(Buffer.from("name;price\nЧай;1000"))).toThrow("не похож на Excel");
  });
});

describe("П7: разбор загрузки каталога", () => {
  it("заголовки в любом порядке и по-узбекски, единицы и суммы с валютой", () => {
    const { rows, errors } = parseImportTable([
      ["Nomi", "Narx", "Birlik", "Kirim", "Artikul"],
      ["Чай", "12 500 сум", "dona", 10, "T-1"],
      ["Чай", 280000, "quti", null, "T-1"],
      ["Сахар", null, "мешок", "", null],
    ]);
    expect(errors).toEqual([]);
    expect(rows.map((r) => [r.name, r.price, r.unit.kind, r.unit.customName, r.income, r.sku])).toEqual([
      ["Чай", 12500, "PIECE", "", 10, "T-1"],
      ["Чай", 280000, "BOX", "", null, "T-1"],
      ["Сахар", null, "OTHER", "мешок", null, null],
    ]);
  });
  it("ошибочные строки пропускаются с номером строки", () => {
    const { rows, errors } = parseImportTable([
      [],
      ["Название", "Цена", "Приход"],
      ["", 100, null],
      ["Мука", "дорого", null],
      ["Мука", 100, -5],
      ["Соль", 100, null],
      ["соль", 120, null],
    ]);
    expect(rows.map((r) => r.name)).toEqual(["Соль"]);
    expect(errors).toEqual([
      "Строка 3: не указано название",
      "Строка 4: цена — число больше нуля",
      "Строка 5: приход — число не меньше нуля",
      "Строка 7: повтор строки 6",
    ]);
  });
  it("без столбца «Название» — понятная ошибка", () => {
    expect(parseImportTable([["Цена"], [1]]).errors[0]).toContain("Нет столбца «Название»");
  });
});

describe("счётчики разделов меню", () => {
  const hrefs = ["/shop", "/shop/orders", "/shop/cart", "/shop/debts", "/shop/profile"];
  it("ссылка относится к самому точному разделу", () => {
    expect(sectionOf("/shop/orders/abc", hrefs)).toBe("/shop/orders");
    expect(sectionOf("/shop/orders?status=x", hrefs)).toBe("/shop/orders");
    expect(sectionOf("/shop/cart/sup1", hrefs)).toBe("/shop/cart");
    expect(sectionOf("/shop", hrefs)).toBe("/shop");
    expect(sectionOf("/shop/unknown", hrefs)).toBe("/shop");
    expect(sectionOf("/shopping", hrefs)).toBeNull();
    expect(sectionOf("https://evil.uz/shop", hrefs)).toBeNull();
    expect(sectionOf(null, hrefs)).toBeNull();
    expect(sectionOf("/courier", ["/supplier", "/supplier/delivery"], { "/courier": "/supplier/delivery" })).toBe("/supplier/delivery");
    expect(sectionOf("/courier/cash", ["/supplier", "/supplier/delivery"], { "/courier": "/supplier/delivery" })).toBe("/supplier/delivery");
  });

  it("подсчёт, максимум и перенос скрытых разделов в «Ещё»", () => {
    const b = countBySection(["/shop/orders/1", "/shop/orders/2", "/shop/debts", null], hrefs);
    expect(b).toEqual({ "/shop/orders": 2, "/shop/debts": 1 });
    expect(mergeMax({ a: 2, b: 0 }, { a: 1, c: 3 })).toEqual({ a: 2, c: 3 });
    expect(withOverflow(b, hrefs, ["/shop", "/shop/orders", "/shop/cart", "/shop/profile"], "/shop/profile")).toEqual({ "/shop/orders": 2, "/shop/debts": 1, "/shop/profile": 1 });
    expect(withOverflow({ "/shop/orders": 1 }, hrefs, hrefs, "/shop/profile")).toEqual({ "/shop/orders": 1 });
  });

  it("страница закрывает уведомления, которые ведут ровно на неё", () => {
    expect(seenLinks("/shop/orders/1")).toEqual(["/shop/orders/1", "/shop/orders/1?", "/shop/orders/1#"]);
    expect(seenLinks("/shop/orders/1?placed=1")[0]).toBe("/shop/orders/1");
  });

  it("автоматический артикул", () => {
    expect(formatSku(1)).toBe("A-00001");
    expect(formatSku(123456)).toBe("A-123456");
  });
});

describe("цвет долга магазина в приложении поставщика", () => {
  it("просрочка — красный, долг в срок — жёлтый, переплата — зелёный", async () => {
    const { debtTone } = await import("@/lib/finance-core");
    expect(debtTone(500_000, 200_000)).toBe("overdue");
    expect(debtTone(500_000, 0)).toBe("due");
    expect(debtTone(500_000)).toBe("due");
    expect(debtTone(-150_000)).toBe("prepay");
    expect(debtTone(0)).toBe("none");
    expect(debtTone(0.001)).toBe("none");
  });
  it("итоги: долг считают только просрочка и долг в срок, переплата отдельно", async () => {
    const { debtSummary } = await import("@/lib/finance-core");
    const s = debtSummary([
      { balance: 4_850_000, tone: "overdue" },
      { balance: 2_300_000, tone: "overdue" },
      { balance: 3_120_000, tone: "due" },
      { balance: -1_200_000, tone: "prepay" },
      { balance: 0, tone: "none" },
    ]);
    expect(s.overdue).toEqual({ amount: 7_150_000, shops: 2 });
    expect(s.due).toEqual({ amount: 3_120_000, shops: 1 });
    expect(s.prepay).toEqual({ amount: 1_200_000, shops: 1 });
    expect(s.owed).toBe(10_270_000);
  });
  it("после оплаты больше долга счёт становится зелёным", async () => {
    const { debtTone } = await import("@/lib/finance-core");
    const balance = 4_850_000 - 5_000_000;
    expect(debtTone(balance, 0)).toBe("prepay");
  });
});
