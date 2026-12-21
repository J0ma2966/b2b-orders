import Link from "next/link";
import { Settings2 } from "lucide-react";
import { cn } from "@/components/ui";
import type { TileBadge, TileGroup } from "@/app/supplier/tiles";
import { TILE_TONE } from "./tile-tone";
import type { T } from "@/lib/i18n/core";

// Плитки, которые есть только у завода с дилерами, обведены пунктиром
const DEALER_ONLY = "/supplier/dealers";

const BADGE: Record<TileBadge["tone"], string> = {
  red: "bg-red-600 text-white",
  amber: "bg-amber-500 text-white",
  blue: "bg-sky-600 text-white",
  green: "bg-emerald-600 text-white",
};


// Плитки главной: группа — заголовок и плитки по 4 в ряд; на плитке — нарисованный значок,
// понятная подпись и цветной счётчик дела в углу
export function HomeTiles({ groups, badges, t }: { groups: TileGroup[]; badges: Record<string, TileBadge>; t: T }) {
  return (
    <div className="space-y-5" data-testid="home-tiles">
      {groups.map((g, gi) => {
        const tone = TILE_TONE[g.key];
        const last = gi === groups.length - 1;
        return (
          <section key={g.key} data-group={g.key}>
            <h2 className="mb-2.5 flex items-center gap-2 px-1 text-base font-bold">
              <span className={cn("size-2.5 rounded-full", tone.dot)} aria-hidden />
              {t(g.label)}
              <span className="ml-auto text-sm font-normal text-gray-400 tabular-nums">{g.tiles.length}</span>
            </h2>
            <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-8">
              {g.tiles.map((tile) => {
                const b = badges[tile.href];
                const Icon = tile.icon;
                return (
                  <li key={tile.href}>
                    <Link
                      href={tile.href}
                      className={cn(
                        "relative flex h-full min-h-[6.25rem] flex-col items-center gap-2 rounded-2xl px-1 pt-3 pb-2.5 text-center transition active:scale-[.97]",
                        tile.href === DEALER_ONLY ? "border-2 border-dashed border-amber-400 bg-amber-50" : "bg-surface shadow-[0_1px_3px_rgb(46_16_101/0.06)] ring-1 ring-gray-200/70 hover:ring-gray-300",
                      )}
                      data-testid="tile"
                      data-href={tile.href}
                    >
                      <span className={cn("grid size-11 place-items-center rounded-2xl", tone.icon)} aria-hidden>
                        <Icon className="size-6" strokeWidth={2} />
                      </span>
                      <span className="text-[11.5px] leading-tight font-medium text-gray-800 hyphens-auto [overflow-wrap:anywhere] sm:text-xs">{t(tile.label)}</span>
                      {b && (
                        <span
                          className={cn("absolute -top-1.5 -right-1 min-w-5 rounded-full px-1.5 py-0.5 text-center text-[11px] leading-none font-bold tabular-nums shadow-sm ring-2 ring-page", BADGE[b.tone])}
                          data-testid="tile-badge"
                          data-tone={b.tone}
                        >
                          {b.text ? t(b.text) : b.n! > 99 ? "99+" : b.n}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
              {last && (
                <li>
                  <Link
                    href="/supplier?tiles=edit"
                    className="flex h-full min-h-[6.25rem] flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-brand-200 px-1 pt-3 pb-2.5 text-center text-brand-700"
                    data-testid="tiles-edit"
                  >
                    <span className="grid size-11 place-items-center rounded-2xl bg-brand-50" aria-hidden>
                      <Settings2 className="size-6" />
                    </span>
                    <span className="text-[11.5px] leading-tight font-semibold sm:text-xs">{t("Настроить плитки")}</span>
                  </Link>
                </li>
              )}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
