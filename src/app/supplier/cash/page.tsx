import { Card, PageHeader } from "@/components/ui";
import { HandoverRow } from "@/components/orders/cash";
import { requireActiveSupplier } from "@/lib/auth/current";
import { courierCash, courierCashDays } from "@/lib/cash";
import { db } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { HandoverForm } from "./form";
import { isDeliverer } from "@/lib/supplier-roles";

// Д1: касса доставщиков — у кого сколько наличных на руках, приём наличных
export default async function SupplierCashPage() {
  const [ctx, t] = await Promise.all([requireActiveSupplier(), getT()]);
  // Сдают кассу доставщики и администраторы, которые развозят сами; владельцу сдавать некому
  const couriers = await db.supplierMember.findMany({ where: { supplierId: ctx.supplier.id, role: { in: ["COURIER", "ADMIN"] } }, include: { user: true }, orderBy: { createdAt: "asc" } });
  const rows = await Promise.all(
    couriers.map(async (c) => ({
      c,
      cash: await courierCash(ctx.supplier.id, c.userId),
      days: [] as Awaited<ReturnType<typeof courierCashDays>>,
      history: await db.cashHandover.findMany({ where: { supplierId: ctx.supplier.id, courierId: c.userId }, orderBy: { createdAt: "desc" }, take: 5 }),
    })),
  );
  const visible = rows.filter((r) => (r.c.isActive && isDeliverer(r.c)) || r.cash.onHand !== 0);
  await Promise.all(visible.map(async (r) => (r.days = await courierCashDays(ctx.supplier.id, r.c.userId, r.cash.onHand))));
  // В таблице по дням — числа без «сум» (валюта в заголовке), чтобы на телефоне не переносились
  const num = (n: number) => t.money(n).replace(/\s\S+$/, "");
  const totalOnHand = visible.reduce((s, r) => s + r.cash.onHand, 0);
  return (
    <>
      <PageHeader title="Касса доставщиков" subtitle={t("Наличные, полученные при доставке, минус принятые от доставщика")} />
      {visible.length > 0 && (
        <Card className="mb-4 flex items-baseline justify-between gap-3" data-testid="cash-total">
          <span className="text-sm text-gray-500">{t("Всего на руках у доставщиков")}</span>
          <span className="text-2xl font-bold tabular-nums">{t.money(totalOnHand)}</span>
        </Card>
      )}
      {visible.length === 0 && <p className="text-sm text-gray-500">{t("Доставщиков пока нет")}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {visible.map(({ c, cash, history, days }) => (
          <Card key={c.id} className="space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-semibold">{c.user.fullName}</h2>
              <span className="text-xl font-bold tabular-nums">{t.money(cash.onHand)}</span>
            </div>
            <p className="text-sm text-gray-500">{t("Сегодня получено {sum} по {n} заказам", { sum: t.money(cash.today), n: cash.todayOrders })}</p>
            {/* По дням: взял у магазинов, сдал вам, осталось на руках на конец дня. Дни без движения не показываем */}
            <table className="w-full text-sm" data-testid="cash-days">
              <thead>
                <tr className="text-left text-xs text-gray-500">
                  <th className="py-1 font-medium">{t("День")}</th>
                  <th className="py-1 text-right font-medium">{t("Взял")}</th>
                  <th className="py-1 text-right font-medium">{t("Сдал")}</th>
                  <th className="py-1 text-right font-medium">{t("Осталось")}, {t("сум")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {days.filter((d, i) => i === 0 || d.took || d.handed).map((d) => (
                  <tr key={d.day}>
                    <td className="py-1.5 pr-2 whitespace-nowrap">{d.day.slice(8, 10)}.{d.day.slice(5, 7)}</td>
                    <td className="px-1 py-1.5 text-right whitespace-nowrap tabular-nums">{d.took ? num(d.took) : "·"}</td>
                    <td className="px-1 py-1.5 text-right whitespace-nowrap text-emerald-700 tabular-nums">{d.handed ? num(d.handed) : "·"}</td>
                    <td className={d.left > 0 ? "py-1.5 pl-1 text-right font-semibold whitespace-nowrap text-red-700 tabular-nums" : "py-1.5 pl-1 text-right whitespace-nowrap tabular-nums"}>{num(d.left)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {cash.onHand > 0 && <HandoverForm courierId={c.userId} onHand={cash.onHand} />}
            {history.length > 0 && (
              <ul className="divide-y divide-gray-100 rounded-lg ring-1 ring-gray-100">
                {history.map((h) => (
                  <HandoverRow key={h.id} h={h} t={t} />
                ))}
              </ul>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
