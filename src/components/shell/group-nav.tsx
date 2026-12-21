"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { useT } from "@/lib/i18n/client";
import { supplierWhere, type NavGroup } from "@/app/supplier/nav";
import type { NavBadges } from "./nav-links";
import { GROUP_TONE } from "./group-tone";
import { useCrumbName } from "./crumb-name";

function isOn(pathname: string, href: string) {
  return href === "/supplier" ? pathname === "/supplier" : pathname === href || pathname.startsWith(href + "/");
}

// Активный пункт — самый длинный подходящий путь (иначе «Районы» горели бы вместе с «Районами → Дни»)
function activeHref(pathname: string, groups: NavGroup[]) {
  let best = "";
  for (const g of groups) for (const i of g.items) if ((isOn(pathname, i.href) || (i.also ?? []).some((a) => isOn(pathname, a))) && i.href.length > best.length) best = i.href;
  return best;
}

function Count({ n, className }: { n: number; className?: string }) {
  if (n <= 0) return null;
  return (
    <span className={cn("ml-auto min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-bold tabular-nums", className ?? "bg-red-600 text-white")} data-testid="nav-badge">
      {n > 99 ? "99+" : n}
    </span>
  );
}

// Меню слева на компьютере: 5 групп с цветным значком, внутри — разделы группы.
// Те же группы и в том же порядке, что в нижней панели телефона.
export function GroupSideNav({ groups, badges }: { groups: NavGroup[]; badges?: NavBadges }) {
  const pathname = usePathname() ?? "";
  const t = useT();
  const active = activeHref(pathname, groups);
  return (
    <nav className="space-y-3" data-testid="group-side-nav">
      {groups.map((g) => {
        const tone = GROUP_TONE[g.key];
        const single = g.items.length === 1;
        const groupOn = g.items.some((i) => i.href === active) || pathname === g.href;
        return (
          <section key={g.key} data-group={g.key}>
            <Link
              href={g.href}
              className={cn(
                "flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-sm font-semibold",
                single && groupOn ? cn(tone.soft, tone.text) : "text-gray-800 hover:bg-gray-100",
              )}
            >
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", tone.solid)} aria-hidden>
                <Icon emoji={g.icon} className="size-[17px]" />
              </span>
              {t(g.label)}
              <span className="ml-auto flex items-center gap-1.5">
                <Count n={single || !groupOn ? g.items.reduce((s, i) => s + (badges?.[i.href] ?? 0), 0) : 0} />
                {!single && <ChevronRight className={cn("size-4 text-gray-400 transition-transform", groupOn && "rotate-90")} aria-hidden />}
              </span>
            </Link>
            {/* Разделы видны у группы, в которой вы сейчас; у остальных — только заголовок с общим счётчиком */}
            {!single && groupOn && (
              <div className={cn("mt-1 ml-[1.375rem] space-y-0.5 border-l-2 pl-3", groupOn ? tone.border : "border-gray-200")}>
                {g.items.map((i) => {
                  const on = i.href === active;
                  return (
                    <Link
                      key={i.href}
                      href={i.href}
                      aria-current={on ? "page" : undefined}
                      className={cn("flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm", on ? cn(tone.soft, tone.text, "font-semibold") : "text-gray-600 hover:bg-gray-100")}
                    >
                      {t(i.label)}
                      <Count n={badges?.[i.href] ?? 0} />
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </nav>
  );
}

// Планшет (узкий компьютер): 5 групп строкой в шапке
export function GroupBarNav({ groups, badges }: { groups: NavGroup[]; badges?: NavBadges }) {
  const pathname = usePathname() ?? "";
  const t = useT();
  const active = activeHref(pathname, groups);
  return (
    <nav className="flex gap-1.5 overflow-x-auto px-3 pb-2">
      {groups.map((g) => {
        const tone = GROUP_TONE[g.key];
        const on = g.items.some((i) => i.href === active) || pathname === g.href;
        const n = g.items.reduce((s, i) => s + (badges?.[i.href] ?? 0), 0);
        return (
          <Link key={g.key} href={g.href} className={cn("flex shrink-0 items-center gap-2 rounded-xl px-3 py-1.5 text-sm", on ? cn(tone.soft, tone.text, "font-semibold") : "text-gray-700 hover:bg-gray-100")}>
            <Icon emoji={g.icon} className={cn("size-[18px]", tone.text)} />
            {t(g.short)}
            <Count n={n} />
          </Link>
        );
      })}
    </nav>
  );
}

// «Где я» над каждой внутренней страницей: большая кнопка «Назад» (на шаг вверх), путь
// «Главная › Группа › Раздел › Страница» в цвете группы, а на телефоне — разделы группы кнопками.
export function WhereAmI({ groups, badges }: { groups: NavGroup[]; badges?: NavBadges }) {
  const pathname = usePathname() ?? "";
  const t = useT();
  const where = supplierWhere(pathname);
  const named = useCrumbName(pathname);
  if (!where || !where.back) return null;
  const tone = GROUP_TONE[where.group.key];
  const group = groups.find((g) => g.key === where.group.key);
  const sections = group?.items ?? [];
  const active = activeHref(pathname, groups);
  const deep = where.crumbs.length > 3 || (where.crumbs.length === 3 && where.section?.href === where.group.href);
  return (
    <div className="mb-4 space-y-3" data-testid="where-am-i" data-group={where.group.key}>
      <div className="flex items-center gap-3">
        <Link
          href={where.back}
          transitionTypes={["back"]}
          className={cn("flex h-11 shrink-0 items-center gap-1 rounded-xl pr-4 pl-2.5 text-[15px] font-semibold shadow-sm ring-1", tone.soft, tone.text, tone.ring)}
          data-testid="back-button"
        >
          <ChevronLeft className="size-5" strokeWidth={2.4} aria-hidden />
          {t("Назад")}
        </Link>
        <ol className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto text-sm whitespace-nowrap [scrollbar-width:none]" aria-label={t("Где я")}>
          {where.crumbs.map((c, i) => {
            const last = i === where.crumbs.length - 1;
            return (
              <li key={c.href + i} className={cn("flex items-center gap-1", i === 0 && "hidden sm:flex")}>
                {i === 1 && <span className={cn("size-2.5 shrink-0 rounded-full", tone.dot)} aria-hidden />}
                {last ? (
                  <span className={cn("font-semibold", tone.text)} aria-current="page">{named ?? t(c.label)}</span>
                ) : (
                  <Link href={c.href} className="text-gray-500 hover:text-gray-800">{t(c.label)}</Link>
                )}
                {!last && <ChevronRight className="size-3.5 shrink-0 text-gray-300" aria-hidden />}
              </li>
            );
          })}
        </ol>
      </div>
      {/* Разделы группы — на телефоне и планшете (на компьютере они в меню слева). На вложенных страницах
          и на странице «Настройки» (она сама — список разделов) не нужны */}
      {sections.length > 1 && !deep && pathname !== "/supplier/more" && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] lg:hidden" data-testid="group-sections">
          {sections.map((s) => {
            const on = s.href === active;
            return (
              <Link
                key={s.href}
                href={s.href}
                transitionTypes={["tab"]}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm",
                  on ? cn(tone.solid, "font-semibold shadow-sm") : "bg-surface text-gray-700 ring-1 ring-gray-200",
                )}
              >
                <Icon emoji={s.icon} className="size-4" />
                {t(s.label)}
                <Count n={badges?.[s.href] ?? 0} className={on ? "bg-white text-red-600" : undefined} />
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
