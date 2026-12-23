import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, CalendarDays, Phone, TriangleAlert } from "lucide-react";
import { TabButtons } from "@/components/ui/tab-buttons";
import { ExportLink } from "@/components/ui/export-link";
import { cn, EmptyState } from "@/components/ui";
import { Avatar } from "@/components/shop/ui";
import { db } from "@/lib/db";
import { requireShopOwner } from "@/lib/auth/current";
import { debtEntries } from "@/lib/delivery";
import { getT } from "@/lib/i18n/server";
import { accountState } from "@/lib/accounts";
import { PAYMENT_LABEL } from "@/lib/order-core";
import { fileUrl } from "@/lib/storage-url";

// Задолженность магазина по каждому поставщику (ТЗ п. 75): общий долг и лимит, поставщики, последние операции
export default async function ShopDebtsPage({ searchParams }: PageProps<"/shop/debts">) {
  const [ctx, t, sp] = await Promise.all([requireShopOwner(), getT(), searchParams]);
  const tab = sp.tab === "ops" ? "ops" : "suppliers";
  const accounts = await db.shopAccount.findMany({ where: { shopId: ctx.shop.id }, include: { supplier: true }, orderBy: { balance: "desc" } });
  const [histories, states] = await Promise.all([
    Promise.all(accounts.map((a) => debtEntries(a.id, 50))),
    Promise.all(accounts.map((a) => accountState(db, ctx.shop.id, a.supplierId))),
  ]);
  const rows = accounts.map((a, i) => {
    const balance = Number(a.balance);
    const limit = a.creditAllowed && a.creditLimit !== null ? Number(a.creditLimit) : null;
    const usage = limit ? Math.max(0, balance) / limit : 0;
    return { a, balance, limit, usage, aging: states[i].aging };
  });
  const total = rows.reduce((s, r) => s + Math.max(0, r.balance), 0);
  // Деньги магазина у поставщиков (переплата, предоплата)
  const prepaid = rows.reduce((s, r) => s + Math.max(0, -r.balance), 0);
  // Самое срочное: сперва просрочка, иначе ближайший срок оплаты
  const overdue = rows.filter((r) => (r.aging?.overdueAmount ?? 0) > 0).sort((x, y) => y.aging!.overdueAmount - x.aging!.overdueAmount);
  const nextDue = rows.filter((r) => r.aging && r.balance > 0).sort((x, y) => x.aging!.dueDate.getTime() - y.aging!.dueDate.getTime())[0];
  const feed = histories
    .flatMap((h, i) => h.map((e) => ({ ...e, supplier: accounts[i].supplier.displayName })))
    .sort((x, y) => y.occurredAt.getTime() - x.occurredAt.getTime())
    .slice(0, 60);
  // Операции по дням: «22 декабря» → строки
  const days: { day: string; rows: typeof feed }[] = [];
  for (const e of feed) {
    const day = t.day(e.occurredAt);
    if (days.at(-1)?.day !== day) days.push({ day, rows: [] });
    days.at(-1)!.rows.push(e);
  }
  const currency = t.money(0).replace(/^0\s/, "");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        <h1 className="font-display text-[1.75rem] leading-tight font-bold tracking-tight">{t("Задолженность")}</h1>
        <ExportLink href="/api/export/shop/debts" />
      </div>
      {accounts.length === 0 ? (
        <EmptyState>{t("Задолженности нет")}</EmptyState>
      ) : (
        <>
          <section className="rounded-[1.75rem] bg-night p-5 text-white">
            <div className="text-sm text-white/60">{t("Вы должны поставщикам")}</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-display text-[2.4rem] leading-none font-bold tracking-tight tabular-nums">{t.money(total).replace(/\s\S+$/, "")}</span>
              <span className="font-display text-lg font-bold text-white/50">{currency}</span>
            </div>
            {prepaid > 0 && (
              <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-lime px-4 py-2.5 text-night" data-testid="shop-money">
                <span className="text-sm font-semibold">{t("Ваши деньги у поставщиков")}</span>
                <b className="font-display whitespace-nowrap tabular-nums">{t.money(prepaid)}</b>
              </div>
            )}
            {overdue.length > 0 ? (
              <div className="mt-5 flex items-center gap-3 rounded-2xl bg-coral px-4 py-3 text-night">
                <TriangleAlert className="size-5 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1 text-sm font-semibold">
                  {t("Просрочено у {name}: {days} дн.", { name: overdue[0].a.supplier.displayName, days: overdue[0].aging!.overdueDays })}
                </span>
                <span className="font-display font-bold tabular-nums">{t.money(overdue[0].aging!.overdueAmount).replace(/\s\S+$/, "")}</span>
              </div>
            ) : nextDue ? (
              <div className="mt-5 flex items-center gap-3 rounded-2xl bg-coral px-4 py-3 text-night">
                <CalendarDays className="size-5 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1 text-sm font-semibold">{t("Ближайшая оплата: {date}", { date: t.date(nextDue.aging!.dueDate) })}</span>
                <span className="font-display font-bold tabular-nums">{t.money(nextDue.balance).replace(/\s\S+$/, "")}</span>
              </div>
            ) : null}
          </section>

          <TabButtons
            testId="debt-tabs"
            active={tab}
            tabs={[
              { key: "suppliers", label: "Поставщики", href: "/shop/debts", count: rows.length },
              { key: "ops", label: "Операции", href: "/shop/debts?tab=ops" },
            ]}
          />

          {tab === "suppliers" ? (
            <ul className="space-y-2.5" data-testid="shop-acts">
              {[...rows]
                .sort((x, y) => (y.aging?.overdueAmount ?? 0) - (x.aging?.overdueAmount ?? 0) || y.balance - x.balance)
                .map(({ a, balance, limit, aging }) => {
                  const late = (aging?.overdueAmount ?? 0) > 0;
                  return (
                    <li key={a.id} className={cn("rounded-[1.5rem] bg-surface p-4", late && "ring-2 ring-red-300")}>
                      <div className="flex items-center gap-3">
                        <Avatar name={a.supplier.displayName} src={fileUrl(a.supplier.logoPath)} className="size-12 text-sm" />
                        <span className="min-w-0 flex-1 font-bold leading-snug break-words">{a.supplier.displayName}</span>
                      </div>
                      <div
                        className={cn(
                          "mt-3 rounded-xl px-3.5 py-2.5",
                          late ? "bg-red-50 text-red-800" : balance > 0 ? "bg-amber-50 text-amber-900" : "bg-green-50 text-green-800",
                        )}
                      >
                        <div className="font-bold tabular-nums">
                          {balance > 0 ? t("Вы должны {sum}", { sum: t.money(balance) }) : balance < 0 ? t("Ваши деньги у поставщика: {sum}", { sum: t.money(-balance) }) : t("Долга нет")}
                        </div>
                        {late ? (
                          <div className="text-sm font-semibold">{t("Просрочено {sum}, {days} дн.", { sum: t.money(aging!.overdueAmount), days: aging!.overdueDays })}</div>
                        ) : aging && balance > 0 ? (
                          <div className="text-sm">{t("Оплатить до {date}", { date: t.day(aging.dueDate) })}</div>
                        ) : null}
                      </div>
                      <div className="mt-2 text-sm text-gray-600">
                        {!a.creditAllowed
                          ? t("В долг этот поставщик не даёт")
                          : limit
                            ? t("Можно в долг до {limit}, осталось {left}", { limit: t.money(limit), left: t.money(Math.max(0, limit - Math.max(0, balance))) })
                            : t("Можно в долг, без лимита")}
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <Link href={`/shop/act/${a.supplierId}`} className="flex min-h-11 items-center justify-center rounded-xl border border-black/15 bg-page px-2 text-center text-sm font-semibold">
                          {t("Акт сверки")}
                        </Link>
                        <a href={`tel:${a.supplier.phone}`} className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-black/15 bg-page px-2 text-center text-sm font-semibold">
                          <Phone className="size-4" aria-hidden />
                          {t("Позвонить")}
                        </a>
                      </div>
                    </li>
                  );
                })}
            </ul>
          ) : feed.length === 0 ? (
            <EmptyState>{t("Операций пока нет")}</EmptyState>
          ) : (
            <div className="space-y-4" data-testid="debt-ops">
              {days.map((g) => (
                <section key={g.day}>
                  <h2 className="mb-2 text-sm font-bold text-gray-600">{g.day}</h2>
                  <ul className="divide-y divide-black/[0.06] rounded-[1.5rem] bg-surface px-4">
                    {g.rows.map((e) => {
                      const amount = Number(e.amount);
                      const took = amount > 0;
                      const after = Number(e.balanceAfter);
                      const Arrow = took ? ArrowUpRight : ArrowDownLeft;
                      return (
                        <li key={e.id} className="flex items-start gap-3 py-3">
                          <span className={cn("mt-0.5 grid size-9 shrink-0 place-items-center rounded-full", took ? "bg-red-100 text-red-800" : "bg-green-100 text-green-800")}>
                            <Arrow className="size-4" strokeWidth={2.4} aria-hidden />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block leading-snug font-semibold">
                              {e.type === "ORDER_CHARGE"
                                ? t("Взяли товар")
                                : e.type === "CORRECTION"
                                  ? took
                                    ? t("Поставщик добавил к долгу")
                                    : t("Поставщик уменьшил долг")
                                  : t("Вы оплатили")}
                            </span>
                            <span className="block text-sm text-gray-600 break-words">
                              {e.order && (
                                <>
                                  <Link href={`/shop/orders/${e.order.id}`} className="font-semibold text-ink underline underline-offset-4">{t("заказ № {n}", { n: e.order.number })}</Link>
                                  {" · "}
                                </>
                              )}
                              {e.supplier}
                              {e.paymentMethod && <> · {t(PAYMENT_LABEL[e.paymentMethod]).toLowerCase()}</>}
                            </span>
                            {e.type === "CORRECTION" && e.comment && <span className="block text-sm text-gray-600">{t(e.comment)}</span>}
                            <span className="block text-sm text-gray-500">
                              {after > 0 ? t("Долг после: {sum}", { sum: t.money(after) }) : after < 0 ? t("Ваши деньги после: {sum}", { sum: t.money(-after) }) : t("Долга после нет")}
                            </span>
                          </span>
                          <span className={cn("shrink-0 text-right font-bold whitespace-nowrap tabular-nums", took ? "text-red-700" : "text-green-700")}>{t.money(Math.abs(amount)).replace(/\s\S+$/, "")}</span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
