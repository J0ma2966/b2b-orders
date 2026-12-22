import { cache, Suspense, type ReactNode } from "react";
import { getSupplierContext } from "@/lib/auth/current";
import { supplierBadges } from "@/lib/nav-badges";
import { SupplierSwitcher } from "@/app/supplier/switcher";
import { SUPPLIER_GROUPS, SUPPLIER_MOBILE_NAV, SUPPLIER_NAV, supplierGroups, supplierTabs, type NavGroup } from "@/app/supplier/nav";
import { AppShell } from "./app-shell";
import { BottomNav, BottomNavView, type NavBadges } from "./nav-links";
import { GroupBarNav, GroupSideNav, WhereAmI } from "./group-nav";

// Кабинет поставщика: 5 групп меню — на компьютере слева, на телефоне внизу; над страницей — «Где я» и «Назад».
// Тема «supplier» — фиолетовый с белым (globals.css)
export function SupplierShell({ children }: { children: ReactNode }) {
  return (
    <div data-theme="supplier" className="flex min-h-full flex-1 flex-col bg-page text-ink">
    <AppShell
      title="Кабинет поставщика"
      brand={<SupplierBrand />}
      hideLogout
      root="/supplier"
      nav={SUPPLIER_NAV}
      mobileNav={SUPPLIER_MOBILE_NAV}
      bottom={<SupplierBottomNav />}
      side={
        <Suspense fallback={<GroupSideNav groups={SUPPLIER_GROUPS} />}>
          <SupplierSideNav />
        </Suspense>
      }
      bar={<SupplierBarNav />}
      top={<SupplierWhere />}
      context={<SupplierSwitcher />}
    >
      {children}
    </AppShell>
    </div>
  );
}

// Группы с учётом ответа «Как вы продаёте?» и счётчики разделов: заказы, которые ждут ответа,
// мои доставки (если поставщик развозит сам) и непрочитанные уведомления по разделам.
// Кнопка группы в нижней панели получает сумму счётчиков своих разделов.
const loadNav = cache(async (): Promise<{ groups: NavGroup[]; side: NavBadges; bottom: NavBadges } | null> => {
  const ctx = await getSupplierContext();
  if (!ctx || ctx.membership.role === "COURIER") return null;
  const groups = supplierGroups(ctx.supplier.salesMode);
  const badges = await supplierBadges(ctx.auth.user.id, ctx.supplier.id, {
    active: ctx.supplier.status === "ACTIVE",
    delivers: ctx.membership.delivers,
    allHrefs: SUPPLIER_NAV.map((i) => i.href),
    mobileHrefs: [],
    overflowHref: "/supplier/more",
  });
  const bottom: NavBadges = {};
  const tabs = supplierTabs(groups);
  groups.forEach((g) => {
    const tab = tabs.find((x) => x.tone === g.key);
    if (tab) bottom[tab.href] = g.items.reduce((s, i) => s + (badges.side[i.href] ?? 0), 0);
  });
  return { groups, side: badges.side, bottom };
});

async function SupplierBottomNav() {
  const nav = await loadNav();
  if (!nav) return <BottomNavView items={SUPPLIER_MOBILE_NAV} root="/supplier" />;
  return <BottomNav items={supplierTabs(nav.groups)} root="/supplier" badges={nav.bottom} />;
}

async function SupplierSideNav() {
  const nav = await loadNav();
  return <GroupSideNav groups={nav?.groups ?? SUPPLIER_GROUPS} badges={nav?.side} />;
}

async function SupplierBarNav() {
  const nav = await loadNav();
  return <GroupBarNav groups={nav?.groups ?? SUPPLIER_GROUPS} badges={nav?.side} />;
}

async function SupplierWhere() {
  const nav = await loadNav();
  return <WhereAmI groups={nav?.groups ?? SUPPLIER_GROUPS} badges={nav?.side} />;
}

// В шапке — название своей фирмы (а не обрезанное «Кабинет поставщи…»)
async function SupplierBrand() {
  const ctx = await getSupplierContext();
  return <>{ctx?.supplier.displayName ?? "OptoLink"}</>;
}
