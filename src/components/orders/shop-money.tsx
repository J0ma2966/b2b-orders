import { Wallet } from "lucide-react";
import { cn } from "@/components/ui";
import { getT } from "@/lib/i18n/server";

// Деньги магазина у поставщика: переплата или предоплата (баланс счёта меньше нуля).
// Магазин видит, сколько у поставщика его денег; доставщик — чтобы учесть их при оплате на месте.
// Цвет текста — из темы раздела (text-ink, text-gray-500): у доставщика тёмная тема.
export async function ShopMoneyNote({ balance, viewer, compact, className }: { balance: number; viewer: "shop" | "courier"; compact?: boolean; className?: string }) {
  if (!(balance < 0)) return null;
  const t = await getT();
  const sum = t.money(-balance);
  if (compact) {
    return (
      <span data-testid="shop-money" className={cn("inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-xs font-semibold text-ink ring-1 ring-green-200", className)}>
        <Wallet className="size-3.5 shrink-0 text-green-600" strokeWidth={2.2} aria-hidden />
        {t("Деньги магазина у поставщика: {sum}", { sum })}
      </span>
    );
  }
  return (
    <aside data-testid="shop-money" className={cn("flex items-center gap-3 rounded-2xl bg-green-50 px-4 py-3 ring-1 ring-green-200", className)}>
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-green-600 text-white">
        <Wallet className="size-5" strokeWidth={2} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-ink">{t(viewer === "shop" ? "Ваши деньги у поставщика" : "Деньги магазина у поставщика")}</span>
        <span className="block text-xs text-gray-500">{t(viewer === "shop" ? "Зачтутся в оплату следующих заказов" : "Переплата магазина: учтите её при оплате")}</span>
      </span>
      <b className="shrink-0 text-lg text-ink tabular-nums">{sum}</b>
    </aside>
  );
}
