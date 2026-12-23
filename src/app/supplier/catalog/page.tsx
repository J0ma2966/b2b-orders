import Link from "next/link";
import { Badge, ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { FilterBar } from "@/components/ui/filter-bar";
import { LoadMore } from "@/components/ui/load-more";
import { shownFrom, SUPPLIER_STEP } from "@/lib/load-more";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { formatQty, unitName } from "@/lib/catalog";
import { type ProductStock } from "@/lib/stock-view";
import { productStocks } from "@/lib/stock";
import { fileUrl } from "@/lib/storage-url";
import type { Prisma } from "@/generated/prisma/client";
import type { T } from "@/lib/i18n/core";
import { getT } from "@/lib/i18n/server";

export default async function CatalogPage({ searchParams }: PageProps<"/supplier/catalog">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const filter = typeof sp.status === "string" ? sp.status : "";
  // С плиток: «Остатки» (all — все товары, сначала закончившиеся и заканчивающиеся), «Заканчиваются» (low)
  // «Без фото»: одинаковые названия («Конфет») магазин различает только по фото
  const nophoto = sp.photo === "none";
  const stock = nophoto ? "" : sp.stock === "low" || sp.stock === "empty" || sp.stock === "all" || sp.stock === "need" ? sp.stock : "";
  // Список — по 15 товаров, дальше «Показать ещё» (?n=30, 45…)
  const shown = shownFrom(sp, SUPPLIER_STEP);
  // Остатки всех товаров: сумма склада, «заканчиваются» и «закончились» (без пагинации, одним запросом)
  const stocks = await productStocks(ctx.supplier.id);
  const totals = { value: 0, noPrice: 0, low: 0, empty: 0, all: stocks.size };
  for (const s of stocks.values()) {
    totals.value += s.value;
    if (s.noPrice) totals.noPrice++;
    if (s.state !== "ok") totals[s.state]++;
  }
  // «need» — с «Сделать сейчас» главной: заканчиваются и закончились вместе (столько же, сколько на значке)
  const stockIds = stock === "low" || stock === "empty" ? [...stocks].filter(([, s]) => s.state === stock).map(([id]) => id) : null;
  // «Остатки»: порядок — закончились, заканчиваются, остальные; внутри — по названию
  const STATE_ORDER = { empty: 0, low: 1, ok: 2 } as const;
  const stockOrder =
    stock === "all" || stock === "need"
      ? (await db.product.findMany({ where: { supplierId: ctx.supplier.id, archivedAt: null, ...(stock === "need" && { id: { in: [...stocks].filter(([, s]) => s.state !== "ok").map(([id]) => id) } }) }, select: { id: true, name: true } }))
          .sort((a, b) => STATE_ORDER[stocks.get(a.id)?.state ?? "ok"] - STATE_ORDER[stocks.get(b.id)?.state ?? "ok"] || a.name.localeCompare(b.name, "ru"))
          .map((p) => p.id)
      : null;
  const pageIds = stockOrder ? stockOrder.slice(0, shown) : null;
  const categories = await db.category.findMany({ where: { supplierId: ctx.supplier.id }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  const where: Prisma.ProductWhereInput = {
    supplierId: ctx.supplier.id,
    archivedAt: filter === "archived" ? { not: null } : null,
    ...(filter && filter !== "archived" && { categoryId: filter }),
    ...(stockIds && { id: { in: stockIds } }),
    ...(nophoto && { photoPaths: { isEmpty: true } }),
    ...(pageIds && { id: { in: pageIds } }),
    ...(q && {
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { brand: { contains: q, mode: "insensitive" } },
        { sku: { contains: q, mode: "insensitive" } },
      ],
    }),
  };
  const [noPhotoCount, total, found] = await Promise.all([
    db.product.count({ where: { supplierId: ctx.supplier.id, archivedAt: null, photoPaths: { isEmpty: true } } }),
    stockOrder ? Promise.resolve(stockOrder.length) : db.product.count({ where }),
    db.product.findMany({
      where,
      include: { units: { orderBy: { sortOrder: "asc" } }, category: true },
      orderBy: { name: "asc" },
      take: shown,
    }),
  ]);
  const products = pageIds ? pageIds.map((id) => found.find((p) => p.id === id)).filter((p) => !!p) : found;
  // С плитки «Заканчиваются» — экран одной цели: только эти товары и кнопка «Приход товара»
  const focused = !!stock;
  return (
    <>
      <PageHeader
        title={nophoto ? "Товары без фото" : stock === "all" ? "Остатки" : stock === "low" ? "Заканчиваются" : stock === "empty" ? "Закончились" : stock === "need" ? "Товары на исходе" : "Товары"}
        subtitle={stock === "all" ? t("Склад на сумму {sum}", { sum: t.money(totals.value) }) : focused ? t("Пора докупить: {n}", { n: total }) : undefined}
        actions={
          focused ? undefined : <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap" data-testid="catalog-actions">
            <ButtonLink href="/supplier/catalog/categories" variant="secondary">{t("Категории")}</ButtonLink>
            <ButtonLink href="/supplier/catalog/import" variant="secondary">{t("Загрузить из Excel")}</ButtonLink>
            <ButtonLink href="/supplier/income" variant="secondary">{t("+ Приход")}</ButtonLink>
            <ButtonLink href="/supplier/catalog/new">{t("+ Товар")}</ButtonLink>
          </div>
        }
      />
      {focused && (
        <Link href="/supplier/income" className="mb-4 flex h-12 items-center justify-center rounded-2xl bg-brand-600 text-[15px] font-semibold text-on-brand shadow-sm" data-testid="go-income">
          {t("Приход товара")}
        </Link>
      )}
      {/* Склад одним взглядом: сколько товара в деньгах и что пора докупить */}
      {!focused && <div className="mb-4 grid grid-cols-2 gap-2 min-[380px]:grid-cols-3 lg:grid-cols-4" data-testid="stock-summary">
        <div className="col-span-2 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200 min-[380px]:col-span-3 lg:col-span-1">
          <div className="text-xs font-medium text-amber-800">{t("Склад на сумму")}</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-amber-950" data-testid="stock-value">{t.money(totals.value)}</div>
          <div className="mt-0.5 text-xs text-amber-800/80">{totals.noPrice ? t("товаров без цены: {n}", { n: totals.noPrice }) : t("по ценам продажи")}</div>
        </div>
        {(
          [
            ["", "Все товары", totals.all, "bg-surface ring-gray-200 text-gray-900", "bg-gray-900 text-white ring-gray-900"],
            ["low", "Заканчиваются", totals.low, "bg-amber-50 ring-amber-200 text-amber-900", "bg-amber-500 text-white ring-amber-500"],
            ["empty", "Закончились", totals.empty, "bg-red-50 ring-red-200 text-red-900", "bg-red-600 text-white ring-red-600"],
          ] as const
        ).map(([key, label, n, off, on]) => (
          <Link
            key={key}
            href={key ? `/supplier/catalog?stock=${key}` : "/supplier/catalog"}
            data-stock={key || "all"}
            className={`flex flex-col justify-between rounded-2xl px-3 py-2.5 ring-1 sm:p-4 ${stock === key ? on : off}`}
          >
            <span className="text-xs leading-tight font-medium opacity-80">{t(label)}</span>
            <span className="mt-0.5 text-xl font-bold tabular-nums sm:text-2xl">{n}</span>
          </Link>
        ))}
      </div>}
      {!focused && noPhotoCount > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-2xl bg-red-50 px-4 py-3 ring-1 ring-red-200" data-testid="no-photo-banner">
          <div className="min-w-0 flex-1 text-sm text-red-900">
            <div className="font-semibold">{t("Без фото: {n}", { n: noPhotoCount })}</div>
            <div>{t("Добавьте фото — без него магазин не отличит похожие товары")}</div>
          </div>
          {nophoto ? (
            <Link href="/supplier/catalog" className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-red-300 bg-white px-4 text-sm font-semibold text-red-800">{t("Все товары")}</Link>
          ) : (
            <Link href="/supplier/catalog?photo=none" className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-red-300 bg-white px-4 text-sm font-semibold text-red-800">{t("Показать")}</Link>
          )}
        </div>
      )}
      {!focused && (
        <FilterBar
          q={q}
          status={filter}
          allLabel="Все категории"
          statuses={[...categories.map((c) => [c.id, c.name] as [string, string]), ["archived", "🗄 Удалённые из каталога"]]}
          placeholder="Название, бренд, артикул"
        />
      )}
      {products.length === 0 ? (
        <EmptyState>{focused && !q ? t("Всего хватает") : q || filter ? t("Ничего не найдено") : t("Каталог пуст. Добавьте первый товар.")}</EmptyState>
      ) : (
        <Card className="p-0 sm:p-0">
          <ul className="divide-y divide-gray-100">
            {products.map((p) => {
              const photo = fileUrl(p.photoPaths[0]);
              const st = stocks.get(p.id);
              return (
                <li key={p.id}>
                  <Link href={`/supplier/catalog/${p.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 hover:bg-gray-50 sm:flex-nowrap">
                    {photo ? <img src={photo} alt="" className="size-16 shrink-0 self-start rounded-xl bg-white object-contain ring-1 ring-gray-200" /> : <div className="size-16 shrink-0 self-start rounded-xl bg-gray-100" />}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-medium">{p.name}</span>
                        {!p.isAvailable && <Badge color="yellow">{t("Снят с продажи")}</Badge>}
                        {p.archivedAt && <Badge color="gray">{t("Удалён")}</Badge>}
                      </div>
                      <div className="text-xs text-gray-500">
                        {[p.category?.name, p.brand, p.sku && t("арт. {sku}", { sku: p.sku })].filter(Boolean).join(" · ")}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-600">
                        {p.units.filter((u) => u.isActive).map((u) => (
                          <span key={u.id}>
                            {t(unitName(u))}: <b className="text-gray-900">{u.price ? t.money(u.price) : t("без цены")}</b>
                          </span>
                        ))}
                      </div>
                    </div>
                    {st && !p.archivedAt && <StockPill stock={st} t={t} />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <LoadMore shown={products.length} total={total} basePath="/supplier/catalog" params={{ q, status: filter, stock, ...(nophoto && { photo: "none" }) }} step={SUPPLIER_STEP} />
    </>
  );
}

const PILL = { ok: "bg-emerald-50 text-emerald-800 ring-emerald-200", low: "bg-amber-50 text-amber-900 ring-amber-200", empty: "bg-red-50 text-red-700 ring-red-200" };

function StockPill({ stock, t }: { stock: ProductStock; t: T }) {
  const rows = stock.rows.flat();
  return (
    // Телефон: на всю ширину под товаром; компьютер: справа. Одной строкой — коробки, блоки, штуки; ниже — на какую сумму
    <div className="w-full space-y-2 sm:w-64 sm:shrink-0">
      <div className={`flex items-baseline justify-between gap-3 rounded-xl px-3.5 py-2.5 ring-1 ${PILL[stock.state]}`} data-testid="stock-pill" data-state={stock.state}>
        <div className="text-sm font-medium opacity-80">{t(stock.state === "empty" ? "Закончился" : "Остаток")}</div>
        <div className="text-right text-base font-bold tabular-nums">
          {rows.map((r) => `${formatQty(r.qty)} ${t(r.short)}`).join(" + ")}
        </div>
      </div>
      {stock.availValue > 0 && (
        <div className="flex items-baseline justify-between gap-3 rounded-xl bg-surface px-3.5 py-2.5 ring-1 ring-gray-200" data-testid="stock-pill-value">
          <span className="text-sm text-gray-600">{t("На сумму")}</span>
          <b className="text-base tabular-nums">{t.money(stock.availValue)}</b>
        </div>
      )}
    </div>
  );
}
