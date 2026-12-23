import Link from "next/link";
import { ArrowDownLeft, Package, PenLine } from "lucide-react";
import { Card, EmptyState } from "@/components/ui";
import { PAYMENT_LABEL } from "@/lib/order-core";
import { balanceLabel } from "./order-view";
import type { DebtEntryType, PaymentMethod } from "@/generated/prisma/enums";
import { getT } from "@/lib/i18n/server";

export const DEBT_TYPE_LABEL: Record<DebtEntryType, string> = {
  ORDER_CHARGE: "Заказ",
  ORDER_PAYMENT: "Оплата заказа",
  DEBT_PAYMENT: "Погашение",
  CORRECTION: "Корректировка",
};

type Entry = {
  id: string;
  type: DebtEntryType;
  amount: { toString(): string };
  balanceAfter: { toString(): string };
  paymentMethod: PaymentMethod | null;
  comment: string | null;
  occurredAt: Date;
  order: { id: string; number: number | null } | null;
  user?: { fullName: string } | null;
};

// Журнал задолженности (ТЗ п. 43)
export async function DebtHistory({ entries, orderHref }: { entries: Entry[]; orderHref: (id: string) => string }) {
  const t = await getT();
  if (entries.length === 0) return <EmptyState>{t("Операций пока нет")}</EmptyState>;
  return (
    <>
    {/* Телефон: лента операций — значок, что произошло, сумма (долг растёт — фиолетовый, оплата — зелёный) */}
    <Card className="p-0 sm:hidden">
      <ul className="divide-y divide-gray-100" data-testid="debt-feed">
        {entries.map((e) => {
          const amount = Number(e.amount);
          const Icon = e.type === "CORRECTION" ? PenLine : amount > 0 ? Package : ArrowDownLeft;
          return (
            <li key={e.id} className="flex items-center gap-3 px-4 py-3">
              <span className={amount > 0 ? "grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600" : "grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600"} aria-hidden>
                <Icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold leading-snug">
                  {t(DEBT_TYPE_LABEL[e.type])}
                  {e.order && <> · <Link className="text-brand-600" href={orderHref(e.order.id)}>№{e.order.number}</Link></>}
                </span>
                <span className="mt-0.5 block text-sm text-gray-600">
                  {t.day(e.occurredAt)}, {t.dateTime(e.occurredAt).slice(-5)}{e.paymentMethod ? ` · ${t(PAYMENT_LABEL[e.paymentMethod])}` : ""}
                  {/* У заказов комментарий повторяет название операции */}
                  {e.comment && !e.order && !/^погашение долга$/i.test(e.comment.trim()) ? ` · ${t(e.comment)}` : ""}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className={amount > 0 ? "block text-[15px] font-bold whitespace-nowrap tabular-nums" : "block text-[15px] font-bold whitespace-nowrap text-emerald-700 tabular-nums"}>{amount > 0 ? "+" : "−"}{t.money(Math.abs(amount))}</span>
                <span className="block text-xs whitespace-nowrap text-gray-500">{balanceLabel(Number(e.balanceAfter), t)}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
    <Card className="hidden overflow-x-auto p-0 sm:block sm:p-0">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="bg-gray-50 text-xs text-gray-500">
          <tr>
            <th className="px-3 py-2">{t("Дата")}</th><th className="px-3 py-2">{t("Операция")}</th><th className="px-3 py-2">{t("Заказ")}</th>
            <th className="px-3 py-2 text-right">{t("Сумма")}</th><th className="px-3 py-2 text-right">{t("Остаток")}</th><th className="px-3 py-2">{t("Кто, комментарий")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {entries.map((e) => {
            const amount = Number(e.amount);
            return (
              <tr key={e.id} className="align-top">
                <td className="px-3 py-2 whitespace-nowrap">{t.dateTime(e.occurredAt)}</td>
                <td className="px-3 py-2">{t(DEBT_TYPE_LABEL[e.type])}{e.paymentMethod && <div className="text-xs text-gray-500">{t(PAYMENT_LABEL[e.paymentMethod])}</div>}</td>
                <td className="px-3 py-2">{e.order ? <Link className="text-brand-600" href={orderHref(e.order.id)}>№{e.order.number}</Link> : "—"}</td>
                <td className={amount > 0 ? "px-3 py-2 text-right text-red-700" : "px-3 py-2 text-right text-green-700"}>{amount > 0 ? "+" : "−"}{t.money(Math.abs(amount))}</td>
                <td className="px-3 py-2 text-right whitespace-nowrap">{balanceLabel(Number(e.balanceAfter), t)}</td>
                <td className="px-3 py-2 text-xs text-gray-600">{t.person(e.user?.fullName)}{e.comment && <div>{t(e.comment)}</div>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
    </>
  );
}
