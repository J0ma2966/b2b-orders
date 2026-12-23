import { EmptyState } from "@/components/ui";
import { DeliveryHero, DeliveryRow } from "@/components/orders/delivery-card";
import { db } from "@/lib/db";
import { requireDeliverer } from "@/lib/auth/current";
import { WarmPages } from "@/components/orders/offline-sync";
import { isoWeekday, routeEstimate, tashkentDay, yandexRouteUrl } from "@/lib/order-core";
import { kmText, durationText } from "@/lib/route-text";
import { PointsMap, type MapPoint } from "@/components/map/points-map";
import { SubmitButton } from "@/components/ui/submit-button";
import { courierRoute, routeSaving } from "@/lib/route";
import { getT } from "@/lib/i18n/server";
import Link from "next/link";
import { Banknote, CalendarDays, CheckCircle2, Map as MapIcon, Route } from "lucide-react";
import { courierWeek } from "@/lib/delivery-schedule";
import { dayWithDate } from "@/lib/delivery-days";
import { courierCash } from "@/lib/cash";
import { handsOverCash } from "@/lib/supplier-roles";
import { moveRouteAction, resetRouteAction } from "./actions";

const moveBtn = "grid size-9 place-items-center rounded-lg bg-gray-100 text-base text-ink ring-1 ring-gray-300 hover:bg-gray-200 disabled:opacity-30";

// Мои доставки: сегодня и предстоящие (ТЗ п. 74). Сверху — та, которой доставщик занят сейчас,
// ниже — маршрут дня (Д2): кратчайший объезд на карте с км и временем, порядок можно поменять вручную.
export default async function CourierHome({ searchParams }: PageProps<"/courier">) {
  const sp = await searchParams;
  const t = await getT();
  const ctx = await requireDeliverer();
  const [{ route, later, start }, week] = await Promise.all([courierRoute(ctx.supplier.id, ctx.auth.user.id), courierWeek(ctx.supplier.id, ctx.auth.user.id, t)]);
  const todayPlaces = week.days[isoWeekday(tashkentDay(new Date(), 0)) - 1].places;
  const scheduled = week.days.some((d) => d.places.length > 0);
  // Предстоящие — по датам доставки
  const laterByDay = new Map<string, typeof later>();
  for (const o of later) {
    const key = o.deliveryDate!.toISOString().slice(0, 10);
    laterByDay.set(key, [...(laterByDay.get(key) ?? []), o]);
  }
  const replacementsByShop = await db.replacement.groupBy({
    by: ["shopId"],
    where: { supplierId: ctx.supplier.id, courierId: ctx.auth.user.id, status: "ASSIGNED" },
    _count: true,
  });
  const repl = new Map(replacementsByShop.map((r) => [r.shopId, r._count]));
  // Деньги магазинов у поставщика (переплата): доставщик учитывает их при оплате на месте
  const shopIds = [...new Set([...route, ...later].map((o) => o.shopId))];
  const prepaid = new Map(
    (await db.shopAccount.findMany({ where: { supplierId: ctx.supplier.id, shopId: { in: shopIds }, balance: { lt: 0 } }, select: { shopId: true, balance: true } })).map((a) => [a.shopId, Number(a.balance)]),
  );
  const cash = await courierCash(ctx.supplier.id, ctx.auth.user.id);
  const handsOver = handsOverCash(ctx.membership.role);
  // В пути — первой, затем по маршруту
  const [current, ...queue] = route;
  const routeUrl = route.length > 1 ? yandexRouteUrl(route) : null;
  const manual = route.some((o) => o.routeOrder !== null);
  // Путь дня: км и время по точкам; при ручном порядке — сколько можно сократить
  const est = routeEstimate(route, start);
  const saving = manual ? await routeSaving(ctx.supplier.id, ctx.auth.user.id) : null;
  const canSave = saving !== null && saving.now - saving.best >= 0.1;
  const withPoint = route.filter((o) => o.deliveryLat != null && o.deliveryLng != null);
  const mapPoints: MapPoint[] = [
    ...(start ? [{ ...start, label: "Склад", color: "#6d28d9", size: 8, tag: t("Склад") }] : []),
    ...route.flatMap((o, i) => (o.deliveryLat != null && o.deliveryLng != null ? [{ lat: o.deliveryLat, lng: o.deliveryLng, label: o.shop.name, note: o.shop.address, href: `/courier/orders/${o.id}`, color: "#facc15", darkText: true, num: i + 1 }] : [])),
  ];
  const line = [...(start ? [start] : []), ...withPoint.map((o) => ({ lat: o.deliveryLat!, lng: o.deliveryLng! }))].map((p) => [p.lat, p.lng] as [number, number]);
  const shorter = typeof sp.shorter === "string" ? Number(sp.shorter) : 0;
  const was = typeof sp.was === "string" ? Number(sp.was) : 0;
  return (
    <>
      <WarmPages urls={[...route, ...later].map((o) => `/courier/orders/${o.id}`)} />
      <h1 className="mb-1 text-2xl font-bold">{t("Мои доставки")}</h1>
      <p className="mb-4 text-sm text-gray-500">
        {t("Сегодня")} · {route.length}
        {later.length > 0 && ` · ${t("Предстоящие")} · ${later.length}`}
      </p>
      <Link href="/courier/cash" className="mb-4 flex items-center justify-between rounded-2xl bg-surface px-4 py-3 ring-1 ring-gray-200">
        <span className="flex items-center gap-2.5 text-sm text-gray-500"><span className="grid size-8 place-items-center rounded-xl bg-green-50 text-green-700"><Banknote className="size-[18px]" aria-hidden /></span>{handsOver ? t("Наличные на руках") : t("Наличными сегодня")}</span>
        <b className="tabular-nums">{t.money(handsOver ? cash.onHand : cash.today)}</b>
      </Link>
      {scheduled && (
        <Link href="/courier/schedule" className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-3 ring-1 ring-gray-200" data-testid="courier-schedule-card">
          <span className="flex min-w-0 items-center gap-2.5 text-sm">
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><CalendarDays className="size-[18px]" aria-hidden /></span>
            <span className="min-w-0">
              <span className="block text-gray-500">{t("Сегодня по расписанию")}</span>
              <b className="block truncate">{todayPlaces.length ? todayPlaces.map((p) => p.name).join(", ") : t("Выездов нет")}</b>
            </span>
          </span>
          <span className="shrink-0 text-sm font-semibold text-brand-700">{t("Расписание")}</span>
        </Link>
      )}
      {route.length === 0 && later.length === 0 && <EmptyState>{t("Назначенных доставок пока нет")}</EmptyState>}
      {current && <DeliveryHero o={current} replacements={repl.get(current.shopId)} balance={prepaid.get(current.shopId)} />}
      {queue.length > 0 && (
        <section className="mt-6 space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-sm font-semibold text-gray-500">{t("Маршрут дня")}</h2>
          </div>
          {withPoint.length > 1 && (
            <div className="space-y-2" data-testid="route-plan">
              <PointsMap low points={mapPoints} legend={[]} lines={[{ color: "#eab308", points: line }]} />
              <div className="grid grid-cols-[1fr_1fr_1.5fr] gap-2 text-center">
                <div className="rounded-2xl bg-surface px-1 py-2.5 ring-1 ring-gray-200"><b className="block text-lg tabular-nums">{route.length}</b><span className="text-sm text-gray-500">{t.plural(route.length, "точка", "точки", "точек")}</span></div>
                <div className="rounded-2xl bg-surface px-1 py-2.5 ring-1 ring-gray-200"><b className="block text-lg tabular-nums" data-testid="route-km">{kmText(t, est.km)}</b><span className="text-sm text-gray-500">{t("путь")}</span></div>
                <div className="rounded-2xl bg-surface px-1 py-2.5 ring-1 ring-gray-200"><b className="block text-lg whitespace-nowrap tabular-nums">{durationText(t, est.minutes)}</b><span className="text-sm text-gray-500">{t("в дороге")}</span></div>
              </div>
              {shorter > 0 && (
                <p className="flex items-center gap-2 rounded-2xl bg-green-50 px-4 py-3 text-sm font-semibold text-green-800 ring-1 ring-green-200" data-testid="route-saved">
                  <CheckCircle2 className="size-5 shrink-0" aria-hidden />
                  {t("Путь стал короче на {km} (было {was})", { km: kmText(t, shorter), was: kmText(t, was) })}
                </p>
              )}
              {canSave ? (
                <form action={resetRouteAction}>
                  <SubmitButton className="w-full" pendingText="Считаю путь…" data-testid="route-shortest">
                    <Route className="size-5" aria-hidden />
                    {t("Построить кратчайший путь")}
                  </SubmitButton>
                  <p className="mt-1.5 text-center text-sm text-gray-500">{t("Ваш порядок длиннее на {km}", { km: kmText(t, saving!.now - saving!.best) })}</p>
                </form>
              ) : (
                !shorter && (
                  <p className="flex items-center gap-2 px-1 text-sm text-gray-500" data-testid="route-is-shortest">
                    <CheckCircle2 className="size-5 shrink-0 text-green-600" aria-hidden />
                    {t("Порядок точек — самый короткий путь")}
                  </p>
                )
              )}
            </div>
          )}
          {routeUrl && (
            <a href={routeUrl} target="_blank" rel="noreferrer" className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-gray-100 px-4 text-sm font-semibold text-ink ring-1 ring-gray-300 hover:bg-gray-200">
              <MapIcon className="size-[18px]" aria-hidden />
              {t("Открыть весь маршрут в Яндекс Картах")}
            </a>
          )}
          {queue.map((o, i) => (
            <div key={o.id} className="flex items-center gap-2">
              <span className="w-5 shrink-0 text-center text-sm font-bold text-gray-500 tabular-nums">{i + 2}</span>
              <div className="min-w-0 flex-1">
                <DeliveryRow o={o} balance={prepaid.get(o.shopId)} />
              </div>
              <form action={moveRouteAction} className="flex shrink-0 flex-col gap-1">
                <input type="hidden" name="orderId" value={o.id} />
                <button name="dir" value="up" className={moveBtn} disabled={o.status !== "ASSIGNED" || (i === 0 ? current.status !== "ASSIGNED" : queue[i - 1].status !== "ASSIGNED")} aria-label={t("Раньше: {name}", { name: o.shop.name })}>↑</button>
                <button name="dir" value="down" className={moveBtn} disabled={i === queue.length - 1 || o.status !== "ASSIGNED"} aria-label={t("Позже: {name}", { name: o.shop.name })}>↓</button>
              </form>
            </div>
          ))}
        </section>
      )}
      {later.length > 0 && (
        <section className="mt-6 space-y-2">
          <h2 className="text-sm font-semibold text-gray-500">{t("Предстоящие")}</h2>
          {[...laterByDay.entries()].map(([key, list]) => (
            <div key={key} className="space-y-2">
              <h3 className="pt-1 text-sm font-bold">{dayWithDate(t, new Date(key))} · {list.length}</h3>
              {list.map((o) => <DeliveryRow key={o.id} o={o} balance={prepaid.get(o.shopId)} />)}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
