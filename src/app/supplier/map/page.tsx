import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ButtonLink, Card, cn, EmptyState, PageHeader } from "@/components/ui";
import { FilterBar } from "@/components/ui/filter-bar";
import { LoadMore } from "@/components/ui/load-more";
import { PointsMap, type MapLine, type MapPoint } from "@/components/map/points-map";
import { SubmitButton } from "@/components/ui/submit-button";
import { supplierRoutes } from "@/lib/route";
import { kmText, durationText } from "@/lib/route-text";
import { resetAllRoutesAction } from "./actions";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { loadTerritoryMap } from "@/lib/territory";
import { territoryLabel } from "@/lib/territory-core";
import { DELIVERY_ACTIVE } from "@/lib/order-core";
import { shownFrom, SUPPLIER_STEP } from "@/lib/load-more";
import { getT } from "@/lib/i18n/server";

const COLOR = { office: "#6d28d9", shop: "#16a34a", debt: "#dc2626", delivery: "#f59e0b" };
// Свой цвет у каждого доставщика (по порядку списка; красный, жёлтый и зелёный — только статусы)
const COURIER_COLORS = ["#7c3aed", "#ea580c", "#0891b2", "#db2777", "#2563eb", "#65a30d", "#92400e", "#475569"];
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
  const [shops, deliveries, territories, byId, plan] = await Promise.all([
    db.shop.findMany({
      where: { OR: [{ orders: { some: { supplierId: s.id, status: { not: "DRAFT" } } } }, { accounts: { some: { supplierId: s.id } } }] },
      include: { accounts: { where: { supplierId: s.id } } },
    }),
    db.order.findMany({ where: { supplierId: s.id, status: { in: DELIVERY_ACTIVE } }, include: { shop: true, courier: true }, orderBy: { number: "asc" } }),
    db.supplierTerritory.findMany({ where: { supplierId: s.id } }),
    loadTerritoryMap(),
    supplierRoutes(s.id),
  ]);
  const rows = shops
    .map((sh) => ({ ...sh, debt: Number(sh.accounts[0]?.balance ?? 0) }))
    .sort((a, b) => b.debt - a.debt || a.name.localeCompare(b.name, "ru"));
  const debtors = rows.filter((r) => r.debt > 0);
  const onMap = show === "delivery" ? [] : show === "debt" ? debtors : rows;
  const routes = show ? [] : deliveries.filter((o) => o.deliveryLat && o.deliveryLng);

  const points: MapPoint[] = [];
  if (s.officeLat && s.officeLng && !show) points.push({ lat: s.officeLat, lng: s.officeLng, label: "Главный офис", note: s.officeAddress, color: COLOR.office, size: 11, tag: t("Офис") });
  for (const sh of onMap) {
    points.push({ lat: sh.lat, lng: sh.lng, label: sh.name, note: sh.debt > 0 ? `Долг ${t.money(sh.debt)}` : sh.address, href: `/supplier/shops/${sh.id}`, color: sh.debt > 0 ? COLOR.debt : COLOR.shop, tag: sh.name });
  }
  for (const o of routes) {
    points.push({ lat: o.deliveryLat!, lng: o.deliveryLng!, label: `Доставка №${o.number}`, note: `${o.shop.name}${o.courier ? `, ${o.courier.fullName}` : ""}`, href: `/supplier/orders/${o.id}`, color: COLOR.delivery, size: 7 });
  }
  // «Доставки»: путь дня каждого доставщика своим цветом, точки с номерами по порядку объезда
  const lines: MapLine[] = [];
  const couriers = plan.couriers.map((c, i) => ({ ...c, color: COURIER_COLORS[i % COURIER_COLORS.length] }));
  if (show === "delivery") {
    if (plan.start) points.push({ ...plan.start, label: "Склад", note: s.officeAddress, color: COLOR.office, size: 9, tag: t("Склад") });
    for (const c of couriers) {
      const stops = c.route.filter((o) => o.deliveryLat != null && o.deliveryLng != null);
      c.route.forEach((o, k) => {
        if (o.deliveryLat != null && o.deliveryLng != null) points.push({ lat: o.deliveryLat, lng: o.deliveryLng, label: `${k + 1}. ${o.shop.name}`, note: `${t("Заказ №{n}", { n: o.number })}, ${c.courier.fullName}`, href: `/supplier/orders/${o.id}`, color: c.color, num: k + 1 });
      });
      lines.push({ color: c.color, points: [...(plan.start ? [plan.start] : []), ...stops.map((o) => ({ lat: o.deliveryLat!, lng: o.deliveryLng! }))].map((p) => [p.lat, p.lng]) });
    }
    for (const o of plan.unassigned) if (o.deliveryLat != null && o.deliveryLng != null) points.push({ lat: o.deliveryLat, lng: o.deliveryLng, label: `Доставка №${o.number}`, note: o.shop.name, href: `/supplier/orders/${o.id}`, color: "#9ca3af", size: 7 });
  }

  const needle = q.toLocaleLowerCase("ru");
  const list = (show === "delivery" ? [] : onMap).filter((r) => !needle || r.name.toLocaleLowerCase("ru").includes(needle) || r.address.toLocaleLowerCase("ru").includes(needle));
  const tabs: [Show, string, number][] = [
    ["", "Все", rows.length],
    ["debt", "С долгом", debtors.length],
    ["delivery", "Доставки", deliveries.length],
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
        lines={lines}
        legend={show === "delivery" ? [] : [
          ...(!show ? [{ color: COLOR.office, label: "Офис" }] : []),
          { color: COLOR.shop, label: "Без долга" },
          { color: COLOR.debt, label: "С долгом" },
          ...(!show ? [{ color: COLOR.delivery, label: "Доставки" }] : []),
        ]}
      />

      {show === "delivery" ? (
        <section className="mt-4 space-y-3">
          {deliveries.length === 0 && <EmptyState>{t("Сейчас никто не везёт заказы")}</EmptyState>}
          {couriers.map((c) => (
            <Card key={c.courier.id} className="p-0 sm:p-0" data-testid="map-courier">
              <div className="flex items-center gap-3 px-4 pt-3.5 pb-2.5">
                <span className="size-4 shrink-0 rounded-full" style={{ background: c.color }} aria-hidden />
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-base">{t.person(c.courier.fullName)}</b>
                  <span className="block text-sm text-gray-500 tabular-nums" data-testid="map-courier-km">
                    {c.route.length} {t.plural(c.route.length, "точка", "точки", "точек")} · {kmText(t, c.km)} · {durationText(t, c.minutes)}
                  </span>
                </span>
                {c.done > 0 && <span className="shrink-0 text-sm text-gray-500">{t("доставлено {n}", { n: c.done })}</span>}
              </div>
              <ul className="divide-y divide-gray-100 border-t border-gray-100">
                {c.route.map((o, k) => (
                  <li key={o.id}>
                    <Link href={`/supplier/orders/${o.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50" data-testid="map-row">
                      <span className="grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold text-white" style={{ background: c.color }}>{k + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{o.shop.name}</span>
                        <span className="block text-sm text-gray-500">{t("Заказ №{n}", { n: o.number })}{o.status !== "ASSIGNED" ? ` · ${t("в пути")}` : ""}</span>
                      </span>
                      <ChevronRight className="size-5 shrink-0 text-gray-400" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
          {plan.unassigned.length > 0 && (
            <Card className="p-0 sm:p-0">
              <h2 className="px-4 pt-3.5 pb-2.5 text-base font-bold">{t("Доставщик не назначен")} · {plan.unassigned.length}</h2>
              <ul className="divide-y divide-gray-100 border-t border-gray-100">
                {plan.unassigned.map((o) => (
                  <li key={o.id}>
                    <Link href={`/supplier/orders/${o.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50" data-testid="map-row">
                      <span className="size-3.5 shrink-0 rounded-full bg-gray-400" aria-hidden />
                      <span className="min-w-0 flex-1 truncate font-medium">{t("Заказ №{n}", { n: o.number })} · {o.shop.name}</span>
                      <ChevronRight className="size-5 shrink-0 text-gray-400" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {couriers.some((c) => c.manual) && (
            <form action={resetAllRoutesAction}>
              <SubmitButton className="w-full" pendingText="Считаю путь…" confirm="Порядок, который доставщики поставили сами, сбросится. Пересчитать?" data-testid="map-reset-routes">
                {t("Пересчитать кратчайшие пути")}
              </SubmitButton>
              <p className="mt-1.5 text-center text-sm text-gray-500">{t("Кто-то из доставщиков поставил свой порядок точек")}</p>
            </form>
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
