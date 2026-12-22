import { notFound } from "next/navigation";
import { Card, cn, PageHeader } from "@/components/ui";
import { HandoverRow } from "@/components/orders/cash";
import { requireActiveSupplier } from "@/lib/auth/current";
import { courierCash, courierCashDays } from "@/lib/cash";
import { db } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { formatPhone } from "@/lib/phone";
import { HandoverForm } from "../form";

// Касса одного доставщика: сколько на руках → «Принял наличные» → история по дням (взял, сдал, осталось)
export default async function CourierCashPage({ params }: PageProps<"/supplier/cash/[courierId]">) {
  const [{ courierId }, ctx, t] = await Promise.all([params, requireActiveSupplier(), getT()]);
  const member = await db.supplierMember.findFirst({ where: { supplierId: ctx.supplier.id, userId: courierId, role: { in: ["COURIER", "ADMIN"] } }, include: { user: true } });
  if (!member) notFound();
  const cash = await courierCash(ctx.supplier.id, courierId);
  const [days, history] = await Promise.all([
    courierCashDays(ctx.supplier.id, courierId, cash.onHand),
    db.cashHandover.findMany({ where: { supplierId: ctx.supplier.id, courierId }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  // Дни без движения не показываем, кроме сегодняшнего
  const moved = days.filter((d, i) => i === 0 || d.took || d.handed);
  return (
    <>
      <PageHeader title={t.person(member.user.fullName)} subtitle={formatPhone(member.user.phone)} />
      <Card className="mb-4" data-testid="cash-onhand">
        <div className="text-sm text-gray-600">{t(cash.onHand > 0 ? "Сейчас на руках" : "Всё сдал")}</div>
        <div className={cn("mt-1 text-3xl font-bold tabular-nums", cash.onHand > 0 ? "text-red-700" : "text-emerald-700")}>{t.money(cash.onHand)}</div>
        <div className="mt-1 text-sm text-gray-600">
          {cash.todayOrders ? t("Сегодня собрал {sum} с {n} заказов", { sum: t.money(cash.today), n: cash.todayOrders }) : t("Сегодня денег не собирал")}
        </div>
        {cash.onHand > 0 && (
          <div className="mt-4 border-t border-gray-100 pt-4">
            <HandoverForm courierId={courierId} onHand={cash.onHand} />
          </div>
        )}
      </Card>

      <h2 className="mb-2 px-1 text-base font-bold">{t("По дням")}</h2>
      <ul className="space-y-2" data-testid="cash-days">
        {moved.map((d, i) => (
          <li key={d.day} className="rounded-2xl bg-surface p-3.5 ring-1 ring-gray-200">
            <div className="mb-2 font-semibold">
              {t.day(`${d.day}T12:00:00+05:00`)}
              {i === 0 && <span className="ml-1.5 text-sm font-normal text-gray-500">· {t("сегодня")}</span>}
            </div>
            <dl className="space-y-1 text-[15px]">
              <div className="flex justify-between gap-3">
                <dt className="text-gray-600">{t("Собрал у магазинов")}</dt>
                <dd className="font-semibold tabular-nums">{d.took ? t.money(d.took) : "—"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-gray-600">{t("Сдал вам")}</dt>
                <dd className="font-semibold text-emerald-700 tabular-nums">{d.handed ? t.money(d.handed) : "—"}</dd>
              </div>
              <div className={cn("-mx-1 mt-1.5 flex justify-between gap-3 rounded-lg px-2 py-1.5", d.left > 0 ? "bg-red-50 text-red-800" : "bg-gray-50")}>
                <dt>{t("Осталось на руках")}</dt>
                <dd className="font-bold tabular-nums">{t.money(d.left)}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>

      {history.length > 0 && (
        <>
          <h2 className="mt-5 mb-2 px-1 text-base font-bold">{t("Когда сдавал деньги")}</h2>
          <Card className="p-0 sm:p-0">
            <ul className="divide-y divide-gray-100">
              {history.map((h) => (
                <HandoverRow key={h.id} h={h} t={t} />
              ))}
            </ul>
          </Card>
        </>
      )}
    </>
  );
}
