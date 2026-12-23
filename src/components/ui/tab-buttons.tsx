import Link from "next/link";
import { cn } from "@/components/ui";
import { getT } from "@/lib/i18n/server";

// Крупные кнопки-вкладки одного экрана: «Ждут решения 3 · В работе 1 · Закрыты 12».
// Выбранная — фиолетовая; число под названием, чтобы на узком телефоне ничего не обрезалось.
export async function TabButtons({ tabs, active, testId }: { tabs: { key: string; label: string; href: string; count?: number; urgent?: boolean }[]; active: string; testId?: string }) {
  const t = await getT();
  return (
    <div className={cn("mb-4 grid gap-2", tabs.length === 2 ? "grid-cols-2" : tabs.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3")} data-testid={testId}>
      {tabs.map((tab) => {
        const on = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={on ? "page" : undefined}
            data-tab={tab.key}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center rounded-2xl px-1 py-2 text-center text-sm leading-tight font-semibold ring-1",
              on ? "bg-brand-600 text-on-brand ring-brand-600" : "bg-surface text-gray-800 ring-gray-300",
            )}
          >
            <span>{t(tab.label)}</span>
            {tab.count !== undefined && (
              <span className={cn("mt-0.5 text-base tabular-nums", !on && tab.urgent && tab.count > 0 && "text-red-600")}>{tab.count}</span>
            )}
          </Link>
        );
      })}
    </div>
  );
}
