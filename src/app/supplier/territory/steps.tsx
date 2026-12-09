import Link from "next/link";
import { Check } from "lucide-react";
import { cn } from "@/components/ui";
import { getT } from "@/lib/i18n/server";

// Три шага настройки доставки: районы → кто куда ездит → дни. Каждый шаг можно открыть в любой момент.
const STEPS = [
  { href: "/supplier/territory", title: "Районы", sub: "Куда возите" },
  { href: "/supplier/territory/couriers", title: "Доставщики", sub: "Кто в какой район" },
  { href: "/supplier/territory/days", title: "Дни", sub: "Когда выезжают" },
];

export async function TerritorySteps({ step, done = [] }: { step: 1 | 2 | 3; done?: number[] }) {
  const t = await getT();
  return (
    <nav aria-label={t("Шаги")} className="mb-5 grid grid-cols-3 gap-2">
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
              "flex min-w-0 items-center gap-1.5 rounded-2xl px-2 py-2 ring-1 transition-colors sm:gap-2.5 sm:px-3 sm:py-2.5",
              current ? "bg-brand-600 text-on-brand ring-brand-600" : "bg-surface ring-gray-200 hover:ring-brand-500",
            )}
          >
            <span
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold sm:size-8 sm:text-sm",
                current ? "bg-white/20" : ok ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500",
              )}
            >
              {ok ? <Check className="size-4" strokeWidth={3} aria-hidden /> : n}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-semibold sm:text-sm">{t(s.title)}</span>
              <span className={cn("hidden truncate text-xs sm:block", current ? "opacity-80" : "text-gray-500")}>{t(s.sub)}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
