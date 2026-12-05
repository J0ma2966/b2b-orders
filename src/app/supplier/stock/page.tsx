import Link from "next/link";
import { Package } from "lucide-react";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { FilterBar } from "@/components/ui/filter-bar";
import { PAGE_SIZE, Pagination, pageFrom } from "@/components/ui/pagination";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { formatQty, unitName } from "@/lib/catalog";
import type { Prisma } from "@/generated/prisma/client";
import { getT } from "@/lib/i18n/server";
import { lowStockUnitIds } from "@/lib/stock";
import { fileUrl } from "@/lib/storage-url";
import { StockTiles, availTone } from "@/components/supplier/stock-tiles";

// Остатки: физический, резерв, доступный (ТЗ п. 18)
export default async function StockPage({ searchParams }: PageProps<"/supplier/stock">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const filter = typeof sp.status === "string" ? sp.status : "";
  const page = pageFrom(sp);
  const low = filter === "low" ? await lowStockUnitIds(ctx.supplier.id) : [];
  const where: Prisma.ProductUnitWhereInput = {
    ...(filter === "low" && { id: { in: low } }),
    product: { supplierId: ctx.supplier.id, archivedAt: null, ...(q && { name: { contains: q, mode: "insensitive" } }) },
    ...(filter === "empty" && { physicalQty: { lte: 0 } }),
    ...(filter === "reserved" && { reservedQty: { gt: 0 } }),
  };
  const [total, units] = await Promise.all([
    db.productUnit.count({ where }),
    db.productUnit.findMany({
      where,
      include: { product: true, baseUnit: true },
      orderBy: [{ product: { name: "asc" } }, { sortOrder: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);
  return (
    <>
      <PageHeader title="Остатки" subtitle="Доступный остаток = физический − зарезервированный" />
      <FilterBar q={q} status={filter} allLabel="Все" statuses={[["low", "Мало на складе"], ["empty", "Закончились"], ["reserved", "Есть резерв"]]} placeholder="Товар" />
      {units.length === 0 ? (
        <EmptyState>{t("Нет товаров")}</EmptyState>
      ) : (
        <>
        {/* Телефон: карточка с фото товара, под ней три остатка разными цветами */}
        <div className="space-y-3 sm:hidden">
          {units.map((u) => {
            const avail = Number(u.physicalQty) - Number(u.reservedQty);
            const photo = fileUrl(u.product.photoPaths[0]);
            const threshold = u.lowStockThreshold !== null && Number(u.lowStockThreshold) > 0 ? Number(u.lowStockThreshold) : null;
            return (
              <Link key={u.id} href={`/supplier/stock/${u.id}`} className="block rounded-2xl bg-surface p-3 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_4px_14px_-4px_rgb(0_0_0/0.06)] ring-1 ring-gray-200/70">
                <span className="flex items-center gap-3">
                  {photo ? (
                    <img src={photo} alt="" className="size-16 shrink-0 rounded-xl bg-white object-contain ring-1 ring-gray-200" />
                  ) : (
                    <span className="grid size-16 shrink-0 place-items-center rounded-xl bg-gray-100 text-gray-400"><Package className="size-7" aria-hidden /></span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 block text-sm font-semibold leading-snug">{u.product.name}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 font-medium text-gray-700">{t(unitName(u))}</span>
                      {u.baseUnit && <span>{t("1 = {n} {unit}", { n: formatQty(u.baseQty!), unit: t(unitName(u.baseUnit)) })}</span>}
                      {!u.baseUnit && threshold !== null && <span>{t("порог {qty}", { qty: formatQty(threshold) })}</span>}
                    </span>
                  </span>
                </span>
                <span className="mt-3 block">
                  {u.baseUnit ? (
                    // Л4: остаток коробки ведётся в базовой единице — показываем только, сколько целых доступно
                    <span className={`flex items-baseline justify-between rounded-xl px-3 py-2 ring-1 ${availTone(avail, null)}`}>
                      <span className="text-xs font-medium">{t("Доступно")}</span>
                      <span className="text-lg font-bold tabular-nums">{formatQty(avail)}</span>
                    </span>
                  ) : (
                    <StockTiles physical={u.physicalQty} reserved={u.reservedQty} threshold={u.lowStockThreshold} t={t} />
                  )}
                </span>
                {!u.baseUnit && threshold !== null && (
                  // Запас относительно порога: полоска заполнена при тройном пороге и больше
                  <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-gray-100" aria-hidden>
                    <span className={`progress-fill block h-full rounded-full ${stockBar(avail, threshold)}`} style={{ width: `${Math.max(4, Math.min(100, Math.round((avail / (threshold * 3)) * 100)))}%` }} />
                  </span>
                )}
              </Link>
            );
          })}
        </div>
        <Card className="hidden overflow-x-auto p-0 sm:block sm:p-0">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="border-b border-gray-200 text-left text-xs text-gray-500">
              <tr>
                <th className="px-4 py-2 font-medium">{t("Товар")}</th>
                <th className="px-4 py-2 text-right font-medium">{t("Физический")}</th>
                <th className="px-4 py-2 text-right font-medium">{t("Резерв")}</th>
                <th className="px-4 py-2 text-right font-medium">{t("Доступно")}</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {units.map((u) => {
                const avail = Number(u.physicalQty) - Number(u.reservedQty);
                return (
                  <tr key={u.id}>
                    <td className="px-4 py-2">
                      <span className="flex items-center gap-3">
                        {fileUrl(u.product.photoPaths[0]) ? (
                          <img src={fileUrl(u.product.photoPaths[0])!} alt="" className="size-10 shrink-0 rounded-lg bg-white object-contain ring-1 ring-gray-200" />
                        ) : (
                          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-gray-100 text-gray-400"><Package className="size-5" aria-hidden /></span>
                        )}
                        <span>
                          <Link href={`/supplier/catalog/${u.productId}`} className="hover:underline">{u.product.name}</Link>
                          <span className="text-gray-500"> · {t(unitName(u))}</span>
                        </span>
                      </span>
                    </td>
                    {u.baseUnit ? (
                      // Л4: остаток этой единицы ведётся в базовой
                      <td colSpan={2} className="px-4 py-2 text-right text-xs text-gray-500">{t("1 = {n} {unit}", { n: formatQty(u.baseQty!), unit: t(unitName(u.baseUnit)) })}</td>
                    ) : (
                      <>
                        <td className="px-4 py-2 text-right font-medium text-brand-700 tabular-nums">{formatQty(u.physicalQty)}</td>
                        <td className="px-4 py-2 text-right font-medium text-sky-700 tabular-nums">{formatQty(u.reservedQty)}</td>
                      </>
                    )}
                    <td className={`px-4 py-2 text-right font-semibold tabular-nums ${stockTone(avail, u.lowStockThreshold)}`}>
                      {formatQty(avail)}
                      {u.lowStockThreshold !== null && <span className="block text-xs font-normal text-gray-400">{t("порог {qty}", { qty: formatQty(u.lowStockThreshold) })}</span>}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <Link href={`/supplier/stock/${u.id}`} className="text-xs text-brand-600">{t("Журнал")}</Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
        </>
      )}
      <Pagination page={page} total={total} basePath="/supplier/stock" params={{ q, status: filter }} />
    </>
  );
}

function stockTone(avail: number, threshold: unknown) {
  return avail <= 0 ? "text-red-600" : threshold !== null && avail < Number(threshold) ? "text-yellow-700" : "text-emerald-700";
}

function stockBar(avail: number, threshold: number) {
  return avail <= 0 || avail < threshold / 2 ? "bg-red-600" : avail < threshold ? "bg-amber-500" : "bg-brand-500";
}
