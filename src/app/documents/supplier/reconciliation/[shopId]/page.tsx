import { notFound } from "next/navigation";
import { PrintBar } from "@/components/orders/print-button";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { reconcile } from "@/lib/finance-core";
import { formatPhone } from "@/lib/phone";
import type { DebtEntryType } from "@/generated/prisma/enums";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Акт сверки") };
}

const TZ = 5 * 3_600_000; // Ташкент
const ymd = (d: Date) => new Date(d.getTime() + TZ).toISOString().slice(0, 10);
// «2026-12-01» → полночь по Ташкенту
const dayStart = (v: string) => new Date(Date.parse(`${v}T00:00:00Z`) - TZ);
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

const TYPE_TEXT: Record<DebtEntryType, string> = {
  ORDER_CHARGE: "Заказ №{n}",
  ORDER_PAYMENT: "Оплата заказа №{n}",
  DEBT_PAYMENT: "Погашение долга",
  CORRECTION: "Корректировка",
};

// Акт сверки с магазином за период: сальдо на начало, заказы и оплаты, сальдо на конец, подписи сторон.
// По умолчанию — с 1-го числа текущего месяца по сегодня (по Ташкенту).
export default async function ReconciliationPage({ params, searchParams }: PageProps<"/documents/supplier/reconciliation/[shopId]">) {
  const [ctx, t] = await Promise.all([requireActiveSupplier(), getT()]);
  const { shopId } = await params;
  const sp = await searchParams;
  const today = ymd(new Date());
  const fromStr = isDay(sp.from) ? sp.from : `${today.slice(0, 8)}01`;
  const toStr = isDay(sp.to) ? sp.to : today;
  const from = dayStart(fromStr);
  const to = new Date(dayStart(toStr).getTime() + 86_400_000);
  const account = await db.shopAccount.findUnique({ where: { shopId_supplierId: { shopId, supplierId: ctx.supplier.id } }, include: { shop: true } });
  if (!account) notFound();
  const entries = await db.debtEntry.findMany({
    where: { accountId: account.id, occurredAt: { lt: to } },
    include: { order: { select: { number: true } } },
    orderBy: { occurredAt: "asc" },
  });
  const r = reconcile(
    entries.map((e) => ({ ...e, amount: Number(e.amount) })),
    from,
    to,
  );
  const money = (n: number) => t.money(Math.abs(n));
  const side = (n: number) => (n > 0 ? t("долг магазина") : n < 0 ? t("переплата магазина") : t("расчёты закрыты"));
  return (
    <>
      <PrintBar back={`/supplier/act/${shopId}?period=custom&from=${fromStr}&to=${toStr}`} />
      <form className="mb-4 flex flex-wrap items-end gap-2 print:hidden" data-testid="recon-period">
        <label className="text-xs text-gray-500">
          {t("С")}
          <input type="date" name="from" defaultValue={fromStr} className="mt-1 block rounded-md border border-gray-300 px-2 py-1.5 text-sm" />
        </label>
        <label className="text-xs text-gray-500">
          {t("По")}
          <input type="date" name="to" defaultValue={toStr} className="mt-1 block rounded-md border border-gray-300 px-2 py-1.5 text-sm" />
        </label>
        <button className="rounded-md bg-brand-600 px-3 py-1.5 text-sm text-on-brand">{t("Показать")}</button>
      </form>
      <h1 className="text-center text-xl font-bold">{t("Акт сверки")}</h1>
      <p className="mt-1 text-center text-gray-600">{t("за период с {from} по {to}", { from: t.date(from), to: t.date(dayStart(toStr)) })}</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <div className="text-xs text-gray-500">{t("Поставщик")}</div>
          <div className="font-semibold">{ctx.supplier.legalName}</div>
          <div>{formatPhone(ctx.supplier.phone)}</div>
        </div>
        <div>
          <div className="text-xs text-gray-500">{t("Магазин")}</div>
          <div className="font-semibold">{account.shop.name}</div>
          <div>{formatPhone(account.shop.phone)}</div>
        </div>
      </div>
      <div className="mt-4 overflow-x-auto print:overflow-visible">
        <table className="w-full border-collapse border border-gray-400 text-left" data-testid="recon-table">
          <thead>
            <tr className="bg-gray-100">
              <th className="border border-gray-400 px-2 py-1">{t("Дата")}</th>
              <th className="border border-gray-400 px-2 py-1">{t("Операция")}</th>
              <th className="border border-gray-400 px-2 py-1 text-right">{t("Начислено")}</th>
              <th className="border border-gray-400 px-2 py-1 text-right">{t("Оплачено")}</th>
              <th className="border border-gray-400 px-2 py-1 text-right">{t("Сальдо")}</th>
            </tr>
          </thead>
          <tbody>
            <tr className="font-semibold">
              <td className="border border-gray-400 px-2 py-1">{t.date(from)}</td>
              <td className="border border-gray-400 px-2 py-1" colSpan={3}>{t("Сальдо на начало периода")}</td>
              <td className="border border-gray-400 px-2 py-1 text-right whitespace-nowrap tabular-nums">{money(r.opening)}</td>
            </tr>
            {r.rows.map((e) => (
              <tr key={e.id}>
                <td className="border border-gray-400 px-2 py-1 whitespace-nowrap">{t.date(e.occurredAt)}</td>
                <td className="border border-gray-400 px-2 py-1">
                  {t(TYPE_TEXT[e.type], { n: e.order?.number ?? "" })}
                  {/* У заказов комментарий повторяет название операции — показываем только у оплат долга и корректировок */}
                  {e.comment && !e.orderId && <span className="block text-xs text-gray-500">{e.comment}</span>}
                </td>
                <td className="border border-gray-400 px-2 py-1 text-right whitespace-nowrap tabular-nums">{e.amount > 0 ? money(e.amount) : ""}</td>
                <td className="border border-gray-400 px-2 py-1 text-right whitespace-nowrap tabular-nums">{e.amount < 0 ? money(e.amount) : ""}</td>
                <td className="border border-gray-400 px-2 py-1 text-right whitespace-nowrap tabular-nums">{money(e.balance)}</td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td className="border border-gray-400 px-2 py-1" colSpan={2}>{t("Итого за период")}</td>
              <td className="border border-gray-400 px-2 py-1 text-right whitespace-nowrap tabular-nums">{money(r.charged)}</td>
              <td className="border border-gray-400 px-2 py-1 text-right whitespace-nowrap tabular-nums">{money(r.paid)}</td>
              <td className="border border-gray-400 px-2 py-1" />
            </tr>
            <tr className="bg-gray-50 font-bold" data-testid="recon-closing">
              <td className="border border-gray-400 px-2 py-1">{t.date(dayStart(toStr))}</td>
              <td className="border border-gray-400 px-2 py-1" colSpan={3}>{t("Сальдо на конец периода")}</td>
              <td className="border border-gray-400 px-2 py-1 text-right whitespace-nowrap tabular-nums">{money(r.closing)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-4 font-semibold">
        {t("На {date}: {side} {sum}", { date: t.date(dayStart(toStr)), side: side(r.closing), sum: money(r.closing) })}
      </p>
      <div className="mt-10 grid grid-cols-2 gap-8">
        <div>
          <div className="border-b border-gray-400 pb-8" />
          <div className="mt-1 text-xs text-gray-500">{t("Поставщик (подпись)")}</div>
        </div>
        <div>
          <div className="border-b border-gray-400 pb-8" />
          <div className="mt-1 text-xs text-gray-500">{t("Магазин (подпись)")}</div>
        </div>
      </div>
    </>
  );
}
