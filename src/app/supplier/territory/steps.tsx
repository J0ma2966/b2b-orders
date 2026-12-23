import Link from "next/link";
import { Check } from "lucide-react";
import { cn } from "@/components/ui";
import { getT } from "@/lib/i18n/server";
import { db } from "@/lib/db";
import { requireSupplier } from "@/lib/auth/current";

// Настройка доставки: районы → кто куда ездит → дни → минимальная сумма заказа по районам.
// Каждую вкладку можно открыть в любой момент.
const STEPS = [
  { href: "/supplier/territory", title: "Районы", sub: "Куда возите" },
  { href: "/supplier/territory/couriers", title: "Доставщики", sub: "Кто в какой район" },
  { href: "/supplier/territory/days", title: "Дни", sub: "Когда выезжают" },
  { href: "/supplier/territory/min-order", title: "Минимум", sub: "Сумма заказа" },
];

export async function TerritorySteps({ step, done: doneSteps = [] }: { step: 1 | 2 | 3 | 4; done?: number[] }) {
  const t = await getT();
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const hasLimits = (await db.minOrderLimit.count({ where: { supplierId: ctx.supplier.id } })) > 0;
  const done = hasLimits ? [...doneSteps, 4] : doneSteps;
  return (
    <nav aria-label={t("Шаги")} className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {STEPS.map((s, i) => {
        const n = i + 1;
        const current = n === step;
        const ok = done.includes(n) && !current;
        return (
          <Link
            key={s.href}
            href={s.href}
            aria-current={current ? "step" : undefined}
            className={cn(
              "flex min-w-0 items-center gap-2.5 rounded-2xl px-3 py-2.5 ring-1 transition-colors",
              current ? "bg-brand-600 text-on-brand ring-brand-600" : "bg-surface ring-gray-200 hover:ring-brand-500",
            )}
          >
            <span
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold",
                current ? "bg-white/20" : ok ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500",
              )}
            >
              {ok ? <Check className="size-4" strokeWidth={3} aria-hidden /> : n}
            </span>
            <span className="min-w-0 text-left">
              <span className="block text-sm font-semibold">{t(s.title)}</span>
              <span className={cn("block text-xs leading-tight", current ? "opacity-85" : "text-gray-600")}>{t(s.sub)}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
