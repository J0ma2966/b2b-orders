import Link from "next/link";
import { Banknote, ChevronRight, FileText, Phone, Truck, Wallet } from "lucide-react";
import { Card, cn, PageHeader } from "@/components/ui";
import { DebtTag, shopInitials, TONE } from "@/components/supplier/debt";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { supplierDebtStates } from "@/lib/accounts";
import { courierCash } from "@/lib/cash";
import { debtSummary } from "@/lib/finance-core";
import { tashkentDay } from "@/lib/order-core";
import { isDeliverer } from "@/lib/supplier-roles";
import { getT } from "@/lib/i18n/server";

// Этап 2: «Деньги» — одним экраном, кто сколько должен: магазины (просрочено, в срок, переплата),
// наличные у доставщиков, что получено за месяц и последние оплаты. Отсюда — в карточку магазина и кассу.
export default async function SupplierMoneyPage() {
  const [ctx, t] = await Promise.all([requireActiveSupplier(), getT()]);
  const supplierId = ctx.supplier.id;
  const monthStart = new Date(Date.UTC(tashkentDay(new Date()).getUTCFullYear(), tashkentDay(new Date()).getUTCMonth(), 1) - 5 * 3_600_000);
  const [states, members, payments, monthPaid] = await Promise.all([
    supplierDebtStates(supplierId),
    db.supplierMember.findMany({ where: { supplierId, role: { in: ["COURIER", "ADMIN"] } }, include: { user: true } }),
    db.debtEntry.findMany({
      where: { account: { supplierId }, amount: { lt: 0 }, type: { in: ["ORDER_PAYMENT", "DEBT_PAYMENT"] } },
      include: { account: { include: { shop: true } }, order: { select: { number: true } } },
      orderBy: { occurredAt: "desc" },
      take: 8,
    }),
    db.debtEntry.aggregate({ where: { account: { supplierId }, amount: { lt: 0 }, type: { in: ["ORDER_PAYMENT", "DEBT_PAYMENT"] }, occurredAt: { gte: monthStart } }, _sum: { amount: true } }),
  ]);
  const sum = debtSummary([...states.values()]);
  const debtors = [...states.values()].filter((s) => s.balance > 0).sort((a, b) => b.overdueAmount - a.overdueAmount || b.balance - a.balance).slice(0, 10);
  const shops = new Map((await db.shop.findMany({ where: { id: { in: debtors.map((d) => d.shopId) } } })).map((s) => [s.id, s]));
  const couriers = (await Promise.all(members.map(async (m) => ({ m, cash: await courierCash(supplierId, m.userId) })))).filter((r) => (r.m.isActive && isDeliverer(r.m)) || r.cash.onHand !== 0);
  const onHand = couriers.reduce((s, r) => s + r.cash.onHand, 0);
  const received = -Number(monthPaid._sum.amount ?? 0);

  const tiles: { label: string; value: number; sub: string; href: string; className: string; testId: string }[] = [
    { label: "Магазины должны", value: sum.owed, sub: t("{n} маг.", { n: sum.overdue.shops + sum.due.shops }), href: "/supplier/shops?status=debt", className: "bg-surface ring-gray-200", testId: "money-owed" },
    { label: "Из них просрочено", value: sum.overdue.amount, sub: t("{n} маг.", { n: sum.overdue.shops }), href: "/supplier/shops?status=overdue", className: TONE.overdue.soft, testId: "money-overdue" },
    { label: "Наличные у доставщиков", value: onHand, sub: t("{n} чел.", { n: couriers.filter((r) => r.cash.onHand > 0).length }), href: "/supplier/cash", className: "bg-sky-50 text-sky-900 ring-sky-200", testId: "money-couriers" },
    { label: "Получено в этом месяце", value: received, sub: t("оплаты магазинов"), href: "/supplier/reports", className: "bg-emerald-50 text-emerald-900 ring-emerald-200", testId: "money-received" },
  ];

  return (
    <>
      <PageHeader title="Деньги" subtitle={t("Кто сколько должен — одним экраном")} />
      <div className="stagger space-y-5">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {tiles.map((x) => (
            <Link key={x.label} href={x.href} className={cn("block rounded-2xl p-3.5 ring-1", x.className)} data-testid={x.testId}>
              <span className="block text-xs font-semibold opacity-80">{t(x.label)}</span>
              <span className="mt-1 block truncate text-xl font-bold tabular-nums">{t.money(x.value)}</span>
              <span className="block text-xs opacity-70">{x.sub}</span>
            </Link>
          ))}
        </div>
        {sum.prepay.shops > 0 && (
          <p className="text-sm text-gray-600">{t("Предоплата магазинов у вас: {sum} ({n} маг.) — спишется с их следующих заказов.", { sum: t.money(sum.prepay.amount), n: sum.prepay.shops })}</p>
        )}

        <div className="grid gap-5 lg:grid-cols-2">
          <section className="min-w-0">
            <h2 className="mb-2 flex items-center justify-between px-1 font-semibold">
              {t("Кто должен больше всех")}
              <Link href="/supplier/shops" className="flex items-center text-sm font-medium text-brand-600">{t("Все")}<ChevronRight className="size-4" aria-hidden /></Link>
            </h2>
            <Card className="overflow-hidden p-0!">
              {debtors.length === 0 ? (
                <p className="p-4 text-sm text-gray-500">{t("Долгов нет")}</p>
              ) : (
                <ul className="divide-y divide-gray-100" data-testid="debtors">
                  {debtors.map((d) => {
                    const shop = shops.get(d.shopId);
                    if (!shop) return null;
                    return (
                      <li key={d.shopId} className="flex items-center gap-3 px-4 py-3">
                        <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl text-xs font-bold", TONE[d.tone].soft.replace(/ring-\S+/, ""))} aria-hidden>{shopInitials(shop.name)}</span>
                        <Link href={`/supplier/shops/${shop.id}`} className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{shop.name}</span>
                          <DebtTag state={d} t={t} />
                        </Link>
                        <span className={cn("shrink-0 font-bold tabular-nums", TONE[d.tone].text)}>{t.money(d.balance)}</span>
                        <a href={`tel:${shop.phone}`} className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600" aria-label={t("Позвонить")}><Phone className="size-4" aria-hidden /></a>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </section>

          <section className="min-w-0">
            <h2 className="mb-2 flex items-center justify-between px-1 font-semibold">
              {t("Наличные у доставщиков")}
              <Link href="/supplier/cash" className="flex items-center text-sm font-medium text-brand-600">{t("Касса")}<ChevronRight className="size-4" aria-hidden /></Link>
            </h2>
            <Card className="overflow-hidden p-0!">
              {couriers.length === 0 ? (
                <p className="p-4 text-sm text-gray-500">{t("Доставщиков пока нет")}</p>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {couriers.map(({ m, cash }) => (
                    <li key={m.id}>
                      <Link href="/supplier/cash" className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50">
                        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700" aria-hidden><Truck className="size-4" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{t.person(m.user.fullName)}</span>
                          <span className="block text-xs text-gray-500">{t("сегодня взял {sum}", { sum: t.money(cash.today) })}</span>
                        </span>
                        <span className={cn("shrink-0 font-bold tabular-nums", cash.onHand > 0 ? "text-red-700" : "text-gray-400")}>{t.money(cash.onHand)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <h2 className="mt-5 mb-2 px-1 font-semibold">{t("Последние оплаты")}</h2>
            <Card className="overflow-hidden p-0!">
              {payments.length === 0 ? (
                <p className="p-4 text-sm text-gray-500">{t("Оплат пока нет")}</p>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {payments.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700" aria-hidden>{p.type === "DEBT_PAYMENT" ? <Wallet className="size-4" /> : <Banknote className="size-4" />}</span>
                      <span className="min-w-0 flex-1">
                        <Link href={`/supplier/shops/${p.account.shopId}`} className="block truncate font-medium">{p.account.shop.name}</Link>
                        <span className="block text-xs text-gray-500">{t.dateTime(p.occurredAt)} · {p.order ? t("Оплата заказа №{n}", { n: p.order.number }) : t("Погашение долга")}</span>
                      </span>
                      <span className="shrink-0 font-semibold text-emerald-700 tabular-nums">+{t.money(-Number(p.amount))}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>
        </div>

        <Card className="flex items-start gap-3 text-sm">
          <FileText className="mt-0.5 size-5 shrink-0 text-brand-600" aria-hidden />
          <span>{t("Акт сверки с магазином — в карточке магазина, кнопка «Акт сверки». Там же — «Напомнить о долге».")}</span>
        </Card>
      </div>
    </>
  );
}
