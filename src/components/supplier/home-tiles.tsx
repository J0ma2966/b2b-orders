import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/components/ui";
import { GROUP_TONE } from "@/components/shell/group-tone";
import type { NavGroup } from "@/app/supplier/nav";
import type { TileBadge } from "@/app/supplier/tiles";
import type { T } from "@/lib/i18n/core";

const BADGE: Record<TileBadge["tone"], string> = {
  red: "bg-red-600 text-white",
  amber: "bg-amber-400 text-amber-950",
  blue: "bg-sky-600 text-white",
  green: "bg-emerald-600 text-white",
};

// Главная плитками: 4 группы разделов своим цветом, на плитке — значок раздела и счётчик дела
export function HomeTiles({ groups, badges, hidden, t }: { groups: NavGroup[]; badges: Record<string, TileBadge>; hidden: string[]; t: T }) {
  const shown = groups.filter((g) => g.key !== "today").map((g) => ({ ...g, items: g.items.filter((i) => !hidden.includes(i.href)) })).filter((g) => g.items.length > 0);
  return (
    <section className="space-y-4" data-testid="home-tiles">
      <div className="grid gap-4 lg:grid-cols-2">
        {shown.map((g) => {
          const tone = GROUP_TONE[g.key];
          return (
            <div key={g.key} className={cn("rounded-3xl bg-surface p-3 ring-1 sm:p-4", tone.ring)} data-group={g.key}>
              <h2 className={cn("mb-2.5 flex items-center gap-2 px-1 text-[15px] font-semibold", tone.text)}>
                <span className={cn("size-2.5 rounded-full", tone.dot)} aria-hidden />
                {t(g.label)}
              </h2>
              <ul className="grid grid-cols-4 gap-2">
                {g.items.map((i) => {
                  const b = badges[i.href];
                  return (
                    <li key={i.href}>
                      <Link href={i.href} className="flex h-full flex-col items-center gap-1.5 rounded-2xl px-1 py-2.5 text-center hover:bg-gray-50" data-testid="tile" data-href={i.href}>
                        <span className={cn("relative grid size-12 place-items-center rounded-2xl", tone.soft, tone.text)}>
                          <Icon emoji={i.icon} className="size-6" />
                          {b && (
                            <span
                              className={cn("absolute -top-1.5 -right-2.5 min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] leading-none font-bold tabular-nums shadow-sm ring-2 ring-white", BADGE[b.tone])}
                              data-testid="tile-badge"
                              data-tone={b.tone}
                            >
                              {b.text ? t(b.text) : b.n}
                            </span>
                          )}
                        </span>
                        <span className="text-[11px] leading-tight font-medium text-gray-800 hyphens-auto sm:text-xs" title={t(i.label)}>{t(i.tile ?? i.label)}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      <Link href="/supplier?tiles=edit" className="mx-auto flex w-fit items-center gap-2 rounded-full bg-surface px-4 py-2 text-sm font-medium text-gray-700 ring-1 ring-gray-200" data-testid="tiles-edit">
        <SlidersHorizontal className="size-4" aria-hidden />
        {t("Настроить плитки")}
        {hidden.length > 0 && <span className="text-gray-400">· {t("скрыто {n}", { n: hidden.length })}</span>}
      </Link>
    </section>
  );
}
