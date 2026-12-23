import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";
import { Card, cn, EmptyState } from "@/components/ui";
import { DebtTag, debtAmount, NO_DEBT, shopInitials, TONE } from "@/components/supplier/debt";
import { db } from "@/lib/db";
import { supplierDebtStates } from "@/lib/accounts";
import { DEBT_TONE_ORDER } from "@/lib/finance-core";
import type { T } from "@/lib/i18n/core";

// Выбор магазина для экранов одной цели («Принять оплату», «Акт сверки»): поиск и список,
// сверху — кто должен больше и дольше. Нажатие ведёт прямо к действию.
export async function ShopPicker({ supplierId, base, q, debtorsOnly, t }: { supplierId: string; base: string; q: string; debtorsOnly?: boolean; t: T }) {
  const states = await supplierDebtStates(supplierId);
  const shops = await db.shop.findMany({
    where: {
      ...(debtorsOnly
        ? { id: { in: [...states.values()].filter((s) => s.balance > 0).map((s) => s.shopId) } }
        : { OR: [{ orders: { some: { supplierId, status: { not: "DRAFT" } } } }, { accounts: { some: { supplierId } } }] }),
      ...(q && { name: { contains: q, mode: "insensitive" as const } }),
    },
    orderBy: { name: "asc" },
    take: 300,
  });
  const rows = shops
    .map((shop) => ({ shop, state: states.get(shop.id) ?? { ...NO_DEBT, shopId: shop.id } }))
    .sort((a, b) => DEBT_TONE_ORDER[a.state.tone] - DEBT_TONE_ORDER[b.state.tone] || b.state.balance - a.state.balance);
  return (
    <div className="space-y-3">
      <form action={base} role="search" className="relative">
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
        <EmptyState>{q ? t("Магазинов не найдено") : debtorsOnly ? t("Никто не должен — принимать нечего") : t("Магазины появятся после первых заказов")}</EmptyState>
      ) : (
        <Card className="overflow-hidden p-0!">
          <ul className="divide-y divide-gray-100">
            {rows.map(({ shop, state }) => (
              <li key={shop.id}>
                <Link href={`${base}/${shop.id}`} className="relative flex items-center gap-3 px-4 py-3.5 hover:bg-brand-50/40" data-testid="pick-shop" data-tone={state.tone}>
                  {state.tone !== "none" && <span className={cn("absolute inset-y-3.5 left-0 w-[3px] rounded-r", TONE[state.tone].bar)} aria-hidden />}
                  <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl text-sm font-bold", state.tone === "none" ? "bg-brand-50 text-brand-700" : TONE[state.tone].soft.replace(/ring-\S+/, ""))} aria-hidden>
                    {shopInitials(shop.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">{shop.name}</span>
                    {state.tone !== "none" && <DebtTag state={state} t={t} className="mt-0.5" />}
                  </span>
                  <span className={cn("shrink-0 text-[15px] font-bold tabular-nums", TONE[state.tone].text, state.tone === "none" && "text-gray-400")}>{debtAmount(state, t, true)}</span>
                  <ChevronRight className="size-4 shrink-0 text-gray-300" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
