import Link from "next/link";
import { Banknote, ChevronRight, Phone, Wallet } from "lucide-react";
import { Card, cn, EmptyState, PageHeader } from "@/components/ui";
import { LoadMore } from "@/components/ui/load-more";
import { TabButtons } from "@/components/ui/tab-buttons";
import { ExportBar } from "@/components/ui/export-link";
import { DebtTag, shopInitials, TONE } from "@/components/supplier/debt";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { supplierDebtStates } from "@/lib/accounts";
import { cashHolders } from "@/lib/cash";
import { debtSummary } from "@/lib/finance-core";
import { tashkentDay } from "@/lib/order-core";
import { shownFrom, SUPPLIER_STEP } from "@/lib/load-more";
import { isDeliverer } from "@/lib/supplier-roles";
import { getT } from "@/lib/i18n/server";

const TABS = ["overdue", "debt", "paid"] as const;
type Tab = (typeof TABS)[number];

// «Деньги и долги» — один экран вместо двух: сколько вам должны (строками, цифры не обрезаются),
// «Принять оплату», должники по 15 с поиском и последние оплаты.
export default async function SupplierMoneyPage({ searchParams }: PageProps<"/supplier/money">) {
  const [ctx, t, sp] = await Promise.all([requireActiveSupplier(), getT(), searchParams]);
  const supplierId = ctx.supplier.id;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const shown = shownFrom(sp, SUPPLIER_STEP);
  const now = tashkentDay(new Date());
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - 5 * 3_600_000);
  const [states, members, payments, monthPaid] = await Promise.all([
    supplierDebtStates(supplierId),
    // Тот же расчёт, что «У доставщиков» на главной и «Касса доставщиков»
    ctx.supplier.salesMode === "SELF" ? Promise.resolve([]) : cashHolders(supplierId),
    db.debtEntry.findMany({
      where: { account: { supplierId }, amount: { lt: 0 }, type: { in: ["ORDER_PAYMENT", "DEBT_PAYMENT"] } },
      include: { account: { include: { shop: true } }, order: { select: { number: true } } },
      orderBy: { occurredAt: "desc" },
      take: shown,
    }),
    db.debtEntry.aggregate({ where: { account: { supplierId }, amount: { lt: 0 }, type: { in: ["ORDER_PAYMENT", "DEBT_PAYMENT"] }, occurredAt: { gte: monthStart } }, _sum: { amount: true } }),
  ]);
  const sum = debtSummary([...states.values()]);
  const all = [...states.values()].filter((s) => s.balance > 0).sort((a, b) => b.overdueAmount - a.overdueAmount || b.balance - a.balance);
  const overdue = all.filter((s) => s.tone === "overdue");
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : overdue.length ? "overdue" : "debt";
  const shops = new Map((await db.shop.findMany({ where: { id: { in: all.map((d) => d.shopId) } } })).map((s) => [s.id, s]));
  const needle = q.toLocaleLowerCase("ru");
  const list = (tab === "overdue" ? overdue : all).filter((d) => !needle || shops.get(d.shopId)?.name.toLocaleLowerCase("ru").includes(needle));
  const couriers = members.filter((h) => (h.member?.isActive && isDeliverer(h.member)) || h.onHand !== 0);
  const onHand = Math.round(couriers.reduce((s, h) => s + h.onHand, 0) * 100) / 100;
  const received = -Number(monthPaid._sum.amount ?? 0);
  const paymentsTotal = await db.debtEntry.count({ where: { account: { supplierId }, amount: { lt: 0 }, type: { in: ["ORDER_PAYMENT", "DEBT_PAYMENT"] } } });

  // Итоги строками: название слева, сумма справа целиком
  const lines: { label: string; sub: string; value: number; href: string; tone: string; testId: string }[] = [
    { label: "Магазины должны", sub: t("{n} маг.", { n: sum.overdue.shops + sum.due.shops }), value: sum.owed, href: "/supplier/money?tab=debt", tone: "text-gray-900", testId: "money-owed" },
    { label: "Из них просрочено", sub: t("{n} маг.", { n: sum.overdue.shops }), value: sum.overdue.amount, href: "/supplier/money?tab=overdue", tone: sum.overdue.amount > 0 ? "text-red-700" : "text-gray-900", testId: "money-overdue" },
    // Развожу сам — кассы доставщиков нет (как и плитки «Касса доставщиков»)
    ...(ctx.supplier.salesMode === "SELF" ? [] : [{ label: "Наличные у доставщиков", sub: t("{n} чел.", { n: couriers.filter((h) => h.onHand > 0).length }), value: onHand, href: "/supplier/cash", tone: onHand > 0 ? "text-amber-700" : "text-gray-900", testId: "money-couriers" }]),
    { label: "Получено в этом месяце", sub: t("оплаты магазинов"), value: received, href: "/supplier/money?tab=paid", tone: "text-emerald-700", testId: "money-received" },
  ];

  return (
    <>
      <PageHeader title="Деньги и долги" subtitle={t("Сколько вам должны и сколько уже заплатили")} />
      <Card className="mb-3 p-0 sm:p-0">
        <ul className="divide-y divide-gray-100">
          {lines.map((x) => (
            <li key={x.testId}>
              <Link href={x.href} className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50" data-testid={x.testId}>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-gray-600">{t(x.label)} · {x.sub}</span>
                  <span className={cn("block text-xl font-bold tabular-nums", x.tone)}>{t.money(x.value)}</span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-gray-400" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      {sum.prepay.shops > 0 && (
        <p className="mb-3 px-1 text-sm text-gray-600">{t("Предоплата магазинов у вас: {sum} ({n} маг.) — спишется с их следующих заказов.", { sum: t.money(sum.prepay.amount), n: sum.prepay.shops })}</p>
      )}
      <Link href="/supplier/pay" className="mb-5 flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-brand-600 text-[15px] font-semibold text-on-brand shadow-sm" data-testid="go-pay">
        <Wallet className="size-5" aria-hidden />
        {t("Принять оплату")}
      </Link>

      <TabButtons
        testId="money-tabs"
        active={tab}
        tabs={[
          { key: "overdue", label: "Просрочили", href: "/supplier/money?tab=overdue", count: overdue.length, urgent: true },
          { key: "debt", label: "Все долги", href: "/supplier/money?tab=debt", count: all.length },
          { key: "paid", label: "Оплаты", href: "/supplier/money?tab=paid" },
        ]}
      />

      {tab === "paid" ? (
        payments.length === 0 ? (
          <EmptyState>{t("Оплат пока нет")}</EmptyState>
        ) : (
          <>
            <Card className="p-0 sm:p-0">
              <ul className="divide-y divide-gray-100" data-testid="payments">
                {payments.map((p) => (
                  <li key={p.id}>
                    <Link href={`/supplier/shops/${p.account.shopId}`} className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700" aria-hidden>{p.type === "DEBT_PAYMENT" ? <Wallet className="size-5" /> : <Banknote className="size-5" />}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{p.account.shop.name}</span>
                        <span className="block text-sm text-gray-500">{t.day(p.occurredAt)} · {p.order ? t("Оплата заказа №{n}", { n: p.order.number }) : t("Погашение долга")}</span>
                      </span>
                      <span className="shrink-0 font-bold whitespace-nowrap text-emerald-700 tabular-nums">+{t.money(-Number(p.amount))}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
            <LoadMore shown={payments.length} total={paymentsTotal} basePath="/supplier/money" params={{ tab }} step={SUPPLIER_STEP} />
          </>
        )
      ) : (
        <>
          <form action="/supplier/money" className="mb-3">
            <input type="hidden" name="tab" value={tab} />
            <input
              name="q"
              type="search"
              defaultValue={q}
              placeholder={t("Название магазина")}
              aria-label={t("Название магазина")}
              className="block w-full rounded-2xl border-0 bg-surface px-4 py-3 text-base ring-1 ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-brand-500 focus:outline-none"
            />
          </form>
          {list.length === 0 ? (
            <EmptyState>{q ? t("Магазинов не найдено") : tab === "overdue" ? t("Просроченных долгов нет") : t("Долгов нет")}</EmptyState>
          ) : (
            <Card className="p-0 sm:p-0">
              <ul className="divide-y divide-gray-100" data-testid="debtors">
                {list.slice(0, shown).map((d) => {
                  const shop = shops.get(d.shopId);
                  if (!shop) return null;
                  return (
                    <li key={d.shopId} className="flex items-center gap-3 px-4 py-3">
                      <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl text-sm font-bold", TONE[d.tone].soft.replace(/ring-\S+/, ""))} aria-hidden>{shopInitials(shop.name)}</span>
                      <Link href={`/supplier/shops/${shop.id}`} className="min-w-0 flex-1">
                        <span className="block font-semibold">{shop.name}</span>
                        <span className={cn("block text-[15px] font-bold tabular-nums", TONE[d.tone].text)}>{t.money(d.balance)}</span>
                        <DebtTag state={d} t={t} className="mt-0.5" />
                      </Link>
                      <a href={`tel:${shop.phone}`} className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-200" aria-label={t("Позвонить")}>
                        <Phone className="size-5" aria-hidden />
                      </a>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
          <LoadMore shown={Math.min(shown, list.length)} total={list.length} basePath="/supplier/money" params={{ tab, q: q || undefined }} step={SUPPLIER_STEP} />
          {all.length > 0 && <div className="mt-1"><ExportBar href="/api/export/supplier/debts" hint="В файле — все магазины с долгами на сегодня" /></div>}
        </>
      )}
    </>
  );
}
