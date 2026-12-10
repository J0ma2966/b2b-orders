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
    <nav aria-label={t("Шаги")} className="mb-5 grid grid-cols-4 gap-1.5 sm:gap-2">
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
              "flex min-w-0 items-center justify-center gap-1.5 rounded-2xl px-1 py-2.5 ring-1 transition-colors sm:justify-start sm:gap-2.5 sm:px-3",
              current ? "bg-brand-600 text-on-brand ring-brand-600" : "bg-surface ring-gray-200 hover:ring-brand-500",
            )}
          >
            <span
              className={cn(
                "hidden size-8 shrink-0 place-items-center rounded-full text-sm font-bold sm:grid",
                current ? "bg-white/20" : ok ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500",
              )}
            >
              {ok ? <Check className="size-4" strokeWidth={3} aria-hidden /> : n}
            </span>
            <span className="min-w-0 text-center sm:text-left">
              <span className="block truncate text-[12px] font-semibold sm:text-sm">
                {ok && <Check className="mr-0.5 inline size-3 align-[-1px] text-green-600 sm:hidden" strokeWidth={3} aria-hidden />}
                {t(s.title)}
              </span>
              <span className={cn("hidden truncate text-xs sm:block", current ? "opacity-80" : "text-gray-500")}>{t(s.sub)}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
