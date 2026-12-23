import "server-only";
import { db } from "@/lib/db";
import { reconcile } from "@/lib/finance-core";
import type { Cell, Sheet } from "@/lib/xlsx";
import type { T } from "@/lib/i18n/core";
import type { DebtEntryType, PaymentMethod } from "@/generated/prisma/enums";

// Акт сверки с магазином: один расчёт для экрана, печати и Excel.
// Период — «Этот месяц» / «Прошлый месяц» / свои даты (по Ташкенту, включительно).

const TZ = 5 * 3_600_000;
export const ymd = (d: Date) => new Date(d.getTime() + TZ).toISOString().slice(0, 10);
// «2026-12-01» → полночь по Ташкенту
export const dayStart = (v: string) => new Date(Date.parse(`${v}T00:00:00Z`) - TZ);
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export type ActPeriod = "month" | "prev" | "custom";

export function actPeriod(sp: Record<string, string | string[] | undefined>, now = new Date()) {
  const today = ymd(now);
  const [y, m] = today.split("-").map(Number);
  const custom = isDay(sp.from) && isDay(sp.to);
  const period: ActPeriod = custom && sp.period !== "month" && sp.period !== "prev" ? "custom" : sp.period === "prev" ? "prev" : "month";
  let fromStr: string, toStr: string;
  if (period === "custom") {
    [fromStr, toStr] = [sp.from as string, sp.to as string];
    if (fromStr > toStr) [fromStr, toStr] = [toStr, fromStr];
  } else if (period === "prev") {
    const first = new Date(Date.UTC(y, m - 2, 1));
    const last = new Date(Date.UTC(y, m - 1, 0));
    fromStr = first.toISOString().slice(0, 10);
    toStr = last.toISOString().slice(0, 10);
  } else {
    fromStr = `${today.slice(0, 8)}01`;
    toStr = today;
  }
  return { period, fromStr, toStr, from: dayStart(fromStr), to: new Date(dayStart(toStr).getTime() + 86_400_000) };
}

export type ActRow = {
  id: string;
  type: DebtEntryType;
  amount: number;
  balance: number;
  occurredAt: Date;
  orderId: string | null;
  orderNumber: number | null;
  courier: string | null;
  method: PaymentMethod | null;
  comment: string | null;
};

export async function buildAct(supplierId: string, shopId: string, fromStr: string, toStr: string) {
  const from = dayStart(fromStr);
  const to = new Date(dayStart(toStr).getTime() + 86_400_000);
  const account = await db.shopAccount.findUnique({ where: { shopId_supplierId: { shopId, supplierId } }, include: { shop: true } });
  if (!account) return null;
  const entries = await db.debtEntry.findMany({
    where: { accountId: account.id, occurredAt: { lt: to } },
    include: { order: { select: { number: true, courier: { select: { fullName: true } } } } },
    orderBy: { occurredAt: "asc" },
  });
  const r = reconcile(
    entries.map((e) => ({ ...e, amount: Number(e.amount) })),
    from,
    to,
  );
  const rows: ActRow[] = r.rows.map((e) => ({
    id: e.id,
    type: e.type,
    amount: e.amount,
    balance: e.balance,
    occurredAt: e.occurredAt,
    orderId: e.orderId,
    orderNumber: e.order?.number ?? null,
    courier: e.order?.courier?.fullName ?? null,
    method: e.paymentMethod,
    comment: e.comment,
  }));
  const orders = rows.filter((e) => e.type === "ORDER_CHARGE");
  const payments = rows.filter((e) => e.type === "ORDER_PAYMENT" || e.type === "DEBT_PAYMENT");
  const corrections = rows.filter((e) => e.type === "CORRECTION");
  const sum = (list: ActRow[]) => Math.round(list.reduce((s, e) => s + e.amount, 0) * 100) / 100;
  return {
    shop: account.shop,
    balanceNow: Number(account.balance),
    opening: r.opening,
    closing: r.closing,
    took: { n: orders.length, sum: sum(orders) },
    paid: { n: payments.length, sum: -sum(payments) },
    corrected: { n: corrections.length, sum: sum(corrections) },
    rows,
  };
}

export type Act = NonNullable<Awaited<ReturnType<typeof buildAct>>>;

export const ACT_TITLE: Record<DebtEntryType, string> = {
  ORDER_CHARGE: "Заказ №{n}",
  ORDER_PAYMENT: "Оплата",
  DEBT_PAYMENT: "Оплата долга",
  CORRECTION: "Корректировка",
};
export const METHOD_WORD: Record<PaymentMethod, string> = { CASH: "наличными", CARD: "картой", TRANSFER: "переводом" };

// Excel: шапка, «было на начало», все операции, «должен на конец»
export function actSheets(act: Act, fromStr: string, toStr: string, supplierName: string, t: T): Sheet[] {
  // Шапка: «Поставщик — Магазин»
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const plus = act.rows.reduce((s, e) => s + Math.max(0, e.amount), 0);
  const minus = act.rows.reduce((s, e) => s - Math.min(0, e.amount), 0);
  const rows: Cell[][] = [
    [t("Акт сверки"), `${supplierName} — ${act.shop.name}`],
    [t("Период"), `${fromStr.split("-").reverse().join(".")} – ${toStr.split("-").reverse().join(".")}`],
    [],
    [t("Дата"), t("Операция"), t("Взял товара"), t("Заплатил"), t("Долг после")],
    [dayStart(fromStr), t("Было на начало"), null, null, r2(act.opening)],
    ...act.rows.map((e): Cell[] => [
      e.occurredAt,
      [t(ACT_TITLE[e.type], { n: e.orderNumber ?? "" }), e.courier, e.comment && !e.orderId ? e.comment : null].filter(Boolean).join(" · "),
      e.amount > 0 ? r2(e.amount) : null,
      e.amount < 0 ? r2(-e.amount) : null,
      r2(e.balance),
    ]),
    [dayStart(toStr), t("Должен на конец"), r2(plus), r2(minus), r2(act.closing)],
  ];
  return [{ name: t("Акт сверки"), rows }];
}
