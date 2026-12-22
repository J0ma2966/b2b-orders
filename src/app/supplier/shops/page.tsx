import { ExportLink } from "@/components/ui/export-link";
import { LoadMore } from "@/components/ui/load-more";
import { shownFrom, SUPPLIER_STEP } from "@/lib/load-more";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Search } from "lucide-react";
import { Card, cn, EmptyState, PageHeader } from "@/components/ui";
import { DebtTag, debtAmount, NO_DEBT, shopInitials, TONE, TONE_ICON, TONE_LABEL } from "@/components/supplier/debt";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { supplierDebtStates } from "@/lib/accounts";
import { DEBT_TONE_ORDER, debtSummary, type DebtTone } from "@/lib/finance-core";
import { formatPhone } from "@/lib/phone";
import { getT } from "@/lib/i18n/server";

const TONES: DebtTone[] = ["overdue", "due", "prepay"];
const FILTERS = ["overdue", "due", "prepay", "none", "new", "blocked", "credit"] as const;

// Магазины поставщика и задолженность (ТЗ п. 73): сначала просроченные (красный), затем долги в срок (жёлтый),
// переплаты (зелёный) и магазины без долга
export default async function SupplierShopsPage({ searchParams }: PageProps<"/supplier/shops">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const raw = typeof sp.status === "string" ? sp.status : "";
  // Старые ссылки: «С долгом» = просрочка и долг в срок
  // Долги теперь на одном экране «Деньги и долги»
  if (raw === "debt" || raw === "overdue") redirect(`/supplier/money?tab=${raw}`);
  const filter = (FILTERS as readonly string[]).includes(raw) ? raw : "";
  const [shops, states] = await Promise.all([
    db.shop.findMany({
      where: {
        OR: [{ orders: { some: { supplierId: ctx.supplier.id, status: { not: "DRAFT" } } } }, { accounts: { some: { supplierId: ctx.supplier.id } } }],
        ...(q && { name: { contains: q, mode: "insensitive" as const } }),
      },
      include: {
        accounts: { where: { supplierId: ctx.supplier.id } },
        _count: { select: { orders: { where: { supplierId: ctx.supplier.id, status: { in: ["COMPLETED", "PARTIALLY_ACCEPTED"] } } } } },
      },
      orderBy: { name: "asc" },
      take: 300,
    }),
    supplierDebtStates(ctx.supplier.id),
  ]);
  const sum = debtSummary([...states.values()]);
  const rows = shops
    .map((s) => ({ shop: s, state: states.get(s.id) ?? { ...NO_DEBT, shopId: s.id } }))
    .filter(({ state }) => {
      if (filter === "debt") return state.tone === "overdue" || state.tone === "due";
      if ((TONES as string[]).includes(filter) || filter === "none") return state.tone === filter;
      return true;
    })
    .filter(({ shop }) => (filter !== "new" || shop.status === "NEW") && (filter !== "credit" || !!shop.accounts[0]?.creditAllowed) && (filter !== "blocked" || shop.isBlocked))
    .sort((a, b) => DEBT_TONE_ORDER[a.state.tone] - DEBT_TONE_ORDER[b.state.tone] || Math.abs(b.state.balance) - Math.abs(a.state.balance));
  // По 15 магазинов, дальше «Показать ещё» (сначала самые важные — с просрочкой и долгом)
  const shown = shownFrom(sp, SUPPLIER_STEP);
  const visible = rows.slice(0, shown);
  const link = (status: string) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (status) p.set("status", status);
    const s = p.toString();
    return `/supplier/shops${s ? `?${s}` : ""}`;
  };
  const all = shops.map((s) => ({ shop: s, state: states.get(s.id) ?? { ...NO_DEBT, shopId: s.id } }));
  const filters: { key: string; label: string; tone: DebtTone | null; count: number; amount: number | null }[] = [
    ...TONES.map((k) => ({ key: k, label: TONE_LABEL[k], tone: k, count: sum[k].shops, amount: sum[k].amount })),
    { key: "none", label: TONE_LABEL.none, tone: null, count: all.filter((r) => r.state.tone === "none").length, amount: null },
    { key: "new", label: "Новые магазины", tone: null, count: all.filter((r) => r.shop.status === "NEW").length, amount: null },
    { key: "blocked", label: "Заблокированные", tone: null, count: all.filter((r) => r.shop.isBlocked).length, amount: null },
  ];
  // Открыт с плитки главной (?status=…) — экран одной цели, без ряда фильтров
  const focused = !!filter;
  const title = focused ? (FOCUS_TITLE[filter] ?? "Магазины") : "Магазины";
  const focusSum = filter === "debt" ? sum.owed : filter === "overdue" ? sum.overdue.amount : null;
  return (
    <>
      <PageHeader
        title={title}
        subtitle={focusSum !== null ? t("Всего: {sum}", { sum: t.money(focusSum) }) : !focused ? t("Магазины должны: {sum}", { sum: t.money(sum.owed) }) : undefined}
        actions={focused ? undefined : <ExportLink href="/api/export/supplier/debts" />}
      />
      <div className="stagger space-y-3">
        {(filter === "debt" || filter === "overdue") && (
          <Link href="/supplier/pay" className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-brand-600 text-[15px] font-semibold text-on-brand shadow-sm" data-testid="go-pay">
            {t("Принять оплату")}
          </Link>
        )}
        {/* Одна строка фильтров без повторов: у каждого — число магазинов, у долгов — ещё и сумма */}
        {!focused && <nav className="grid grid-cols-2 gap-2 min-[380px]:grid-cols-3 sm:grid-cols-6" aria-label={t("Фильтр")} data-testid="shop-filters">
          {filters.map((f) => {
            const on = filter === f.key;
            const Icon = f.tone ? TONE_ICON[f.tone] : null;
            return (
              <Link
                key={f.key}
                href={link(on ? "" : f.key)}
                aria-current={on ? "page" : undefined}
                data-testid={`sum-${f.key}`}
                className={cn(
                  "flex flex-col rounded-2xl px-3 py-2.5 ring-1",
                  on ? "bg-brand-600 text-on-brand ring-brand-600 shadow-[0_4px_12px_-2px_rgb(109_40_217/0.35)]" : f.tone ? TONE[f.tone].soft : "bg-surface text-gray-700 ring-gray-200",
                )}
              >
                <span className="flex min-h-[2lh] items-start gap-1 text-xs leading-tight font-semibold">
                  {Icon && <Icon className="mt-px size-3.5 shrink-0" aria-hidden />}
                  {t(f.label)}
                </span>
                <span className="mt-1 block text-[15px] font-bold tabular-nums">{t("{n} маг.", { n: f.count })}</span>
                {f.amount !== null && <span className="block truncate text-xs tabular-nums opacity-80">{t.money(f.amount)}</span>}
              </Link>
            );
          })}
        </nav>}

        <form action="/supplier/shops" role="search" className="relative">
          {filter && <input type="hidden" name="status" value={filter} />}
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-gray-400" aria-hidden />
          <input
            name="q"
            type="search"
            defaultValue={q}
            placeholder={t("Название магазина")}
            aria-label={t("Название магазина")}
            className="block w-full rounded-2xl border-0 bg-surface py-3 pr-3 pl-10 text-base ring-1 ring-gray-200 placeholder:text-gray-400 focus:ring-2 focus:ring-brand-500 focus:outline-none sm:text-sm"
          />
        </form>

        {rows.length === 0 ? (
          <EmptyState>{shops.length === 0 && !q ? t("Магазины появятся после первых заказов") : t("Магазинов не найдено")}</EmptyState>
        ) : (
          <Card className="overflow-hidden p-0!">
            <ul className="divide-y divide-gray-100">
              {visible.map(({ shop: s, state }) => (
                <li key={s.id}>
                  <Link href={`/supplier/shops/${s.id}`} className="relative flex items-center gap-3 px-4 py-3 hover:bg-brand-50/40" data-tone={state.tone} data-testid="shop-row">
                    {state.tone !== "none" && <span className={cn("absolute inset-y-3.5 left-0 w-[3px] rounded-r", TONE[state.tone].bar)} aria-hidden />}
                    <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl text-sm font-bold", state.tone === "none" ? "bg-brand-50 text-brand-700" : TONE[state.tone].soft.replace(/ring-\S+/, ""))} aria-hidden>
                      {shopInitials(s.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold">{s.name}</span>
                      <span className="block truncate text-xs text-gray-500">
                        {t("заказов {n}", { n: s._count.orders })} · {formatPhone(s.phone)}
                        {s.accounts[0]?.creditAllowed ? ` · ${t("в долг разрешено")}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className={cn("block text-[15px] font-bold tabular-nums", TONE[state.tone].text, state.tone === "none" && "text-gray-400")}>{debtAmount(state, t, true)}</span>
                      <DebtTag state={state} t={t} className="mt-0.5" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <LoadMore shown={visible.length} total={rows.length} basePath="/supplier/shops" params={{ q, status: filter || undefined }} step={SUPPLIER_STEP} />
      </div>
    </>
  );
}

const FOCUS_TITLE: Record<string, string> = {
  debt: "Долги магазинов",
  overdue: "Просрочили оплату",
  due: "Должны, срок не прошёл",
  prepay: "Предоплата",
  none: "Без долга",
  new: "Новые магазины",
  blocked: "Заблокированные",
  credit: "Работают в долг",
};
