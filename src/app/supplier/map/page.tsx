import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ButtonLink, Card, cn, EmptyState, PageHeader } from "@/components/ui";
import { FilterBar } from "@/components/ui/filter-bar";
import { LoadMore } from "@/components/ui/load-more";
import { PointsMap, type MapPoint } from "@/components/map/points-map";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { loadTerritoryMap } from "@/lib/territory";
import { territoryLabel } from "@/lib/territory-core";
import { DELIVERY_ACTIVE } from "@/lib/order-core";
import { shownFrom, SUPPLIER_STEP } from "@/lib/load-more";
import { getT } from "@/lib/i18n/server";

const COLOR = { office: "#6d28d9", shop: "#16a34a", debt: "#dc2626", delivery: "#f59e0b" };
const SHOWS = ["debt", "delivery"] as const;
type Show = (typeof SHOWS)[number] | "";

// Карта: одна цель — увидеть, где магазины и доставки. Под картой тот же список словами:
// нажал на строку или на точку — открылась карточка магазина или заказа.
export default async function SupplierMapPage({ searchParams }: PageProps<"/supplier/map">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const s = ctx.supplier;
  const sp = await searchParams;
  const show: Show = SHOWS.includes(sp.show as never) ? (sp.show as Show) : "";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const shown = shownFrom(sp, SUPPLIER_STEP);
  const [shops, deliveries, territories, byId] = await Promise.all([
    db.shop.findMany({
      where: { OR: [{ orders: { some: { supplierId: s.id, status: { not: "DRAFT" } } } }, { accounts: { some: { supplierId: s.id } } }] },
      include: { accounts: { where: { supplierId: s.id } } },
    }),
    db.order.findMany({ where: { supplierId: s.id, status: { in: DELIVERY_ACTIVE } }, include: { shop: true, courier: true }, orderBy: { number: "asc" } }),
    db.supplierTerritory.findMany({ where: { supplierId: s.id } }),
    loadTerritoryMap(),
  ]);
  const rows = shops
    .map((sh) => ({ ...sh, debt: Number(sh.accounts[0]?.balance ?? 0) }))
    .sort((a, b) => b.debt - a.debt || a.name.localeCompare(b.name, "ru"));
  const debtors = rows.filter((r) => r.debt > 0);
  const onMap = show === "delivery" ? [] : show === "debt" ? debtors : rows;
  const routes = show === "debt" ? [] : deliveries.filter((o) => o.deliveryLat && o.deliveryLng);

  const points: MapPoint[] = [];
  if (s.officeLat && s.officeLng && !show) points.push({ lat: s.officeLat, lng: s.officeLng, label: "Главный офис", note: s.officeAddress, color: COLOR.office, size: 11, tag: t("Офис") });
  for (const sh of onMap) {
    points.push({ lat: sh.lat, lng: sh.lng, label: sh.name, note: sh.debt > 0 ? `Долг ${t.money(sh.debt)}` : sh.address, href: `/supplier/shops/${sh.id}`, color: sh.debt > 0 ? COLOR.debt : COLOR.shop, tag: sh.name });
  }
  for (const o of routes) {
    points.push({ lat: o.deliveryLat!, lng: o.deliveryLng!, label: `Доставка №${o.number}`, note: `${o.shop.name}${o.courier ? `, ${o.courier.fullName}` : ""}`, href: `/supplier/orders/${o.id}`, color: COLOR.delivery, size: 7, tag: show === "delivery" ? `№${o.number}` : undefined });
  }

  const needle = q.toLocaleLowerCase("ru");
  const list = (show === "delivery" ? [] : onMap).filter((r) => !needle || r.name.toLocaleLowerCase("ru").includes(needle) || r.address.toLocaleLowerCase("ru").includes(needle));
  const tabs: [Show, string, number][] = [
    ["", "Все", rows.length],
    ["debt", "С долгом", debtors.length],
    ["delivery", "Доставки сейчас", deliveries.length],
  ];
  return (
    <>
      <PageHeader title="Карта" subtitle={t("Нажмите на точку или на магазин в списке — откроется его карточка")} />
      <div className="mb-3 grid grid-cols-3 gap-2" data-testid="map-show">
        {tabs.map(([key, label, n]) => (
          <Link
            key={key || "all"}
            href={key ? `/supplier/map?show=${key}` : "/supplier/map"}
            aria-current={show === key ? "page" : undefined}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center rounded-2xl px-1 py-2 text-center text-sm leading-tight font-semibold ring-1",
              show === key ? "bg-brand-600 text-on-brand ring-brand-600" : "bg-surface text-gray-800 ring-gray-300",
            )}
          >
            <span>{t(label)}</span>
            <span className="mt-0.5 text-base tabular-nums">{n}</span>
          </Link>
        ))}
      </div>
      <PointsMap
        tags
        points={points}
        legend={[
          ...(!show ? [{ color: COLOR.office, label: "Офис" }] : []),
          ...(show !== "delivery" ? [{ color: COLOR.shop, label: "Без долга" }, { color: COLOR.debt, label: "С долгом" }] : []),
          ...(show !== "debt" ? [{ color: COLOR.delivery, label: "Доставки" }] : []),
        ]}
      />

      {show === "delivery" ? (
        <section className="mt-5">
          <h2 className="mb-2 px-1 text-base font-bold">{t("Доставки сейчас")}</h2>
          {deliveries.length === 0 ? (
            <EmptyState>{t("Сейчас никто не везёт заказы")}</EmptyState>
          ) : (
            <Card className="p-0 sm:p-0">
              <ul className="divide-y divide-gray-100">
                {deliveries.map((o) => (
                  <li key={o.id}>
                    <Link href={`/supplier/orders/${o.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50" data-testid="map-row">
                      <span className="size-3.5 shrink-0 rounded-full" style={{ background: COLOR.delivery }} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{t("Заказ №{n}", { n: o.number })} · {o.shop.name}</span>
                        <span className="block text-sm text-gray-500">{o.courier ? t.person(o.courier.fullName) : t("Доставщик не назначен")}</span>
                      </span>
                      <ChevronRight className="size-5 shrink-0 text-gray-400" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </section>
      ) : (
        <section className="mt-5">
          <h2 className="mb-2 px-1 text-base font-bold">{t(show === "debt" ? "Магазины с долгом" : "Магазины на карте")}</h2>
          <FilterBar q={q} placeholder="Название или адрес" hidden={{ show: show || undefined }} />
          {list.length === 0 ? (
            <EmptyState>{q ? t("Ничего не найдено") : t("Магазинов пока нет")}</EmptyState>
          ) : (
            <Card className="p-0 sm:p-0">
              <ul className="divide-y divide-gray-100">
                {list.slice(0, shown).map((r) => (
                  <li key={r.id}>
                    <Link href={`/supplier/shops/${r.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50" data-testid="map-row">
                      <span className="size-3.5 shrink-0 rounded-full" style={{ background: r.debt > 0 ? COLOR.debt : COLOR.shop }} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{r.name}</span>
                        <span className="block truncate text-sm text-gray-500">{r.address}</span>
                        {r.debt > 0 && <span className="mt-0.5 block text-sm font-semibold text-red-700 tabular-nums">{t("Долг {sum}", { sum: t.money(r.debt) })}</span>}
                      </span>
                      <ChevronRight className="size-5 shrink-0 text-gray-400" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <LoadMore shown={Math.min(shown, list.length)} total={list.length} basePath="/supplier/map" params={{ show: show || undefined, q: q || undefined }} step={SUPPLIER_STEP} />
        </section>
      )}

      <Card className="mt-5">
        <h2 className="mb-1 font-semibold">{t("Куда вы возите")}</h2>
        <p className="text-sm text-gray-700">{territories.map((x) => territoryLabel(x.territoryId, byId, t)).join("; ") || t("не задана")}</p>
        <ButtonLink href="/supplier/territory" variant="secondary" className="mt-3 w-full">{t("Районы и дни")}</ButtonLink>
      </Card>
    </>
  );
}
