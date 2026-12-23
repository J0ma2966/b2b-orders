import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Card, cn, EmptyState, PageHeader } from "@/components/ui";
import { requireActiveSupplier } from "@/lib/auth/current";
import { cashHolders, courierCash } from "@/lib/cash";
import { getT } from "@/lib/i18n/server";
import { isDeliverer } from "@/lib/supplier-roles";
import { formatPhone } from "@/lib/phone";

// Д1: касса доставщиков. Первый уровень — у кого сколько наличных на руках, одна крупная цифра на человека.
// Нажал на доставщика — его страница: принять наличные и история по дням.
export default async function SupplierCashPage() {
  const [ctx, t] = await Promise.all([requireActiveSupplier(), getT()]);
  // Сдают кассу доставщики и администраторы, которые развозят сами; владельцу сдавать некому
  // Тот же список, что считает «У доставщиков» на главной: сотрудники кроме владельца и бывшие с деньгами
  const holders = await cashHolders(ctx.supplier.id);
  const rows = await Promise.all(holders.map(async (c) => ({ c, cash: await courierCash(ctx.supplier.id, c.userId) })));
  const visible = rows.filter((r) => (r.c.member?.isActive && isDeliverer(r.c.member)) || r.cash.onHand !== 0).sort((a, b) => b.cash.onHand - a.cash.onHand);
  const totalOnHand = visible.reduce((s, r) => s + r.cash.onHand, 0);
  const owing = visible.filter((r) => r.cash.onHand > 0).length;
  return (
    <>
      <PageHeader title="Касса доставщиков" subtitle={t("Сколько наличных от магазинов сейчас у каждого доставщика")} />
      {visible.length === 0 ? (
        <EmptyState>{t("Доставщиков пока нет")}</EmptyState>
      ) : (
        <>
          <Card className="mb-4" data-testid="cash-total">
            <div className="text-sm text-gray-600">{t("Всего на руках у доставщиков")}</div>
            <div className={cn("mt-1 text-3xl font-bold tabular-nums", totalOnHand > 0 ? "text-red-700" : "text-emerald-700")}>{t.money(totalOnHand)}</div>
            <div className="mt-1 text-sm text-gray-600">{owing ? t("Нужно принять у {n} чел.", { n: owing }) : t("Все сдали деньги")}</div>
          </Card>
          <ul className="grid gap-3 lg:grid-cols-2">
            {visible.map(({ c, cash }) => (
              <li key={c.userId}>
                <Link href={`/supplier/cash/${c.userId}`} className="block rounded-2xl bg-surface p-4 ring-1 ring-gray-200 hover:ring-brand-300" data-testid="courier-cash">
                  <div className="flex items-center gap-3">
                    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 font-bold text-brand-700" aria-hidden>
                      {c.user.fullName.split(/\s+/).map((w) => w[0]).slice(0, 2).join("")}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{t.person(c.user.fullName)}</span>
                      <span className="block text-sm text-gray-500">{formatPhone(c.user.phone)}</span>
                      {(!c.member || !c.member.isActive) && <span className="mt-0.5 block text-sm font-semibold text-amber-700">{t("Больше не работает у вас")}</span>}
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-gray-400" aria-hidden />
                  </div>
                  <div className={cn("mt-3 flex items-baseline justify-between gap-3 rounded-xl px-3.5 py-2.5 ring-1", cash.onHand > 0 ? "bg-red-50 text-red-800 ring-red-200" : "bg-emerald-50 text-emerald-800 ring-emerald-200")}>
                    <span className="text-sm font-medium">{t(cash.onHand > 0 ? "На руках" : "Всё сдал")}</span>
                    <b className="text-xl tabular-nums">{t.money(cash.onHand)}</b>
                  </div>
                  <div className="mt-2 text-sm text-gray-600">
                    {cash.todayOrders ? t("Сегодня собрал {sum} с {n} заказов", { sum: t.money(cash.today), n: cash.todayOrders }) : t("Сегодня денег не собирал")}
                  </div>
                  <span className={cn("mt-3 flex min-h-12 items-center justify-center rounded-xl text-[15px] font-semibold ring-1", cash.onHand > 0 ? "bg-brand-600 text-on-brand ring-brand-600" : "bg-surface text-gray-800 ring-gray-300")}>
                    {t(cash.onHand > 0 ? "Принять наличные" : "История по дням")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
