import "server-only";
import { buildReport, courierList, soldPoints, supplierDeliveries } from "@/lib/reports";
import { droppedShops } from "@/lib/dealer-core";
import { parsePeriod, periodRange, salesSeries, toLocalDateInput, type Period } from "@/lib/report-core";
import { ORDER_STATUS_LABEL } from "@/lib/order-core";
import type { T } from "@/lib/i18n/core";
import type { Cell, Sheet } from "@/lib/xlsx";

// «Скачать Excel» внизу каждого отчёта поставщика: в файле ровно то, что на экране (тот же период и выбор).
// /api/export/supplier/{sales|couriers|shops-report|products-report}?period=…&from=…&to=…&courier=…&all=1
export const REPORT_KINDS = ["sales", "couriers", "shops-report", "products-report"] as const;

export function reportRangeOf(sp: URLSearchParams) {
  const raw = parsePeriod(sp.get("period") ?? undefined);
  const period: Period = (["day", "week", "month", "year", "custom"] as Period[]).includes(raw) ? raw : "month";
  const range = periodRange(period, new Date(), { from: sp.get("from") || undefined, to: sp.get("to") || undefined });
  return { range, from: toLocalDateInput(range.from), to: toLocalDateInput(new Date(range.to.getTime() - 1)) };
}

const round = (v: number) => Math.round(v * 100) / 100;

export async function supplierReportSheets(supplierId: string, kind: string, sp: URLSearchParams, t: T): Promise<Sheet[] | null> {
  const { range } = reportRangeOf(sp);
  if (kind === "sales") {
    const [r, points] = await Promise.all([buildReport({ ...range, supplierId }), soldPoints({ supplierId, ...range })]);
    const avg = r.sales.orders ? r.sales.turnover / r.sales.orders : 0;
    return [
      {
        name: t("Итоги"),
        rows: [
          [t("Показатель"), t("Значение")],
          [t("Продано за период"), round(r.sales.turnover)],
          [t("Доставлено заказов"), r.sales.orders],
          [t("Средний заказ"), Math.round(avg)],
          [t("Получено денег"), round(r.finance.paid)],
          [t("Ушло в долг"), round(r.finance.debtFormed)],
        ],
      },
      { name: t("По дням"), rows: [[t("Дата"), t("Сумма")], ...salesSeries(points, range.from, range.to).points.map((p): Cell[] => [p.label, round(p.value)])] },
      { name: t("Лучшие товары"), rows: [[t("Товар"), t("Сумма")], ...r.products.top.slice(0, 5).map((g): Cell[] => [t(g.key), round(g.amount)])] },
      { name: t("Лучшие магазины"), rows: [[t("Магазин"), t("Сумма")], ...r.sales.byShop.slice(0, 5).map((g): Cell[] => [g.key, round(g.amount)])] },
    ];
  }
  if (kind === "couriers") {
    const courierId = sp.get("courier") ?? "";
    if (courierId) {
      const allTime = sp.get("all") === "1";
      const rows = await supplierDeliveries({ supplierId, from: allTime ? null : range.from, to: allTime ? null : range.to, courierId });
      return [
        {
          name: t("История заказов"),
          rows: [
            [t("Заказ"), t("Магазин"), t("Заказан"), t("Доставлен"), t("Кто доставил"), t("Сумма"), t("Принял денег")],
            ...rows.map((r): Cell[] => [
              `№${r.number}`,
              r.shop,
              t.dateTime(r.placedAt),
              r.status === "NOT_DELIVERED" ? t(ORDER_STATUS_LABEL[r.status]) : r.deliveredAt ? t.dateTime(r.deliveredAt) : "—",
              r.courier ?? "—",
              round(r.value),
              round(r.received),
            ]),
          ],
        },
      ];
    }
    const list = courierList(await supplierDeliveries({ supplierId, from: range.from, to: range.to }));
    return [
      {
        name: t("Доставщики"),
        rows: [
          [t("Доставщик"), t("Доставил"), t("Частично"), t("Не доставил"), t("Заказы на сумму"), t("Принял денег")],
          ...list.map((c): Cell[] => [c.name, c.delivered, c.partial, c.failed, round(c.sum), round(c.received)]),
        ],
      },
    ];
  }
  if (kind === "shops-report") {
    const len = range.to.getTime() - range.from.getTime();
    const [now, before] = await Promise.all([
      buildReport({ ...range, supplierId }),
      buildReport({ from: new Date(range.from.getTime() - len), to: range.from, supplierId }),
    ]);
    const nowBy = new Map(now.sales.byShop.map((s) => [s.key, s.amount]));
    const dropped = droppedShops(before.sales.byShop.map((s) => ({ name: s.key, before: s.amount, now: nowBy.get(s.key) ?? 0 })));
    return [
      { name: t("Кто сколько купил"), rows: [[t("Магазин"), t("Заказов"), t("Сумма")], ...now.sales.byShop.map((g): Cell[] => [g.key, g.count ?? 0, round(g.amount)])] },
      ...(dropped.length ? [{ name: t("Стали брать меньше"), rows: [[t("Магазин"), t("Сейчас"), t("Было")], ...dropped.map((d): Cell[] => [d.name, round(d.now), round(d.before)])] }] : []),
    ];
  }
  if (kind === "products-report") {
    const r = await buildReport({ ...range, supplierId });
    return [{ name: t("Что лучше продаётся"), rows: [[t("Товар"), t("Продано"), t("Сумма")], ...r.sales.byProduct.map((g): Cell[] => [t(g.key), g.qty ?? 0, round(g.amount)])] }];
  }
  return null;
}

// Понятное имя файла: «Продажи_01.12–22.12.2026.xlsx», «Долги магазинов_22.12.2026.xlsx»
const FILE_TITLE: Record<string, string> = {
  orders: "Заказы",
  debts: "Долги магазинов",
  catalog: "Товары",
  report: "Отчёт",
  sales: "Продажи",
  couriers: "Доставщики",
  "shops-report": "Покупки магазинов",
  "products-report": "Продажи товаров",
  act: "Акт сверки",
};
const PERIOD_KINDS = new Set(["report", "sales", "couriers", "shops-report", "products-report", "act"]);

const dmy = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return { d, m, y };
};

export function exportFileName(kind: string, sp: URLSearchParams | null, t?: T, extra?: string) {
  const title = t ? t(FILE_TITLE[kind] ?? "Выгрузка") : (FILE_TITLE[kind] ?? "Выгрузка");
  const today = new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);
  let when: string;
  if (sp && PERIOD_KINDS.has(kind) && !(kind === "couriers" && sp.get("all") === "1")) {
    const { from, to } = reportRangeOf(sp);
    const a = dmy(from);
    const b = dmy(to);
    when = from === to ? `${b.d}.${b.m}.${b.y}` : a.y === b.y ? `${a.d}.${a.m}–${b.d}.${b.m}.${b.y}` : `${a.d}.${a.m}.${a.y}–${b.d}.${b.m}.${b.y}`;
  } else {
    const n = dmy(today);
    when = `${n.d}.${n.m}.${n.y}`;
  }
  const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").trim();
  return `${safe(title)}${extra ? ` ${safe(extra)}` : ""}_${when}.xlsx`;
}
