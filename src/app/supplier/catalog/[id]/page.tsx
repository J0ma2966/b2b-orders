import { CrumbName } from "@/components/shell/crumb-name";
import { notFound } from "next/navigation";
import { summaryButton, Alert, Badge, ButtonLink, Card, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { attributesToText, formatQty, unitName } from "@/lib/catalog";
import { toggleArchiveProductAction } from "../actions";
import { ProductCardForm, StockForm } from "./forms";
import { productStock, stockText } from "@/lib/stock-view";
import { getT } from "@/lib/i18n/server";

export default async function ProductPage({ params, searchParams }: PageProps<"/supplier/catalog/[id]">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const { id } = await params;
  const sp = await searchParams;
  const product = await db.product.findUnique({
    where: { id },
    include: {
      units: { orderBy: { sortOrder: "asc" }, include: { priceHistory: { orderBy: { createdAt: "desc" }, take: 5 } } },
    },
  });
  if (!product || product.supplierId !== ctx.supplier.id) notFound();
  const categories = await db.category.findMany({
    where: { supplierId: ctx.supplier.id, OR: [{ isArchived: false }, { id: product.categoryId ?? "" }] },
    orderBy: { name: "asc" },
  });
  const units = product.units.map((u) => ({
    id: u.id,
    label: unitName(u),
    price: u.price?.toString() ?? "",
    isActive: u.isActive,
    minQty: Number(u.minOrderQty) > 0 ? String(Number(u.minOrderQty)) : "",
    physical: Number(u.physicalQty),
    reserved: Number(u.reservedQty),
    baseUnitId: u.baseUnitId,
    baseQty: u.baseQty === null ? null : Number(u.baseQty),
    baseLabel: u.baseUnitId ? unitName(product.units.find((b) => b.id === u.baseUnitId)!) : null,
  }));
  const stock = productStock(
    product.units.map((u) => ({
      id: u.id,
      kind: u.kind,
      customName: u.customName,
      price: u.price === null ? null : Number(u.price),
      physical: Number(u.physicalQty),
      reserved: Number(u.reservedQty),
      baseUnitId: u.baseUnitId,
      baseQty: u.baseQty === null ? null : Number(u.baseQty),
      isActive: u.isActive,
      lowStockThreshold: u.lowStockThreshold === null ? null : Number(u.lowStockThreshold),
    })),
  );
  const baseUnit = product.units.find((u) => !u.baseUnitId);
  const reservedTotal = product.units.reduce((s, u) => s + Number(u.reservedQty), 0);
  return (
    <>
      <CrumbName name={product.name} />
      <PageHeader
        title={product.name}
        subtitle={
          <span className="flex gap-2">
            {product.archivedAt && <Badge>{t("Удалён из каталога {date}", { date: t.dateTime(product.archivedAt) })}</Badge>}
            {!product.isAvailable && <Badge color="yellow">{t("Снят с продажи")}</Badge>}
          </span>
        }
      />
      {sp.created && <div className="mb-4"><Alert tone="success">{t("Товар создан")}</Alert></div>}
        {/* Остаток одним взглядом; приход — на странице «Приход», редкие операции свёрнуты */}
        <Card className="mb-4" data-testid="product-stock">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold">{t("Остаток на складе")}</h2>
              <div className="mt-1 text-2xl font-bold tabular-nums">{stock.parts.map((p) => stockText(p, t)).join(" · ")}</div>
              <div className="text-sm text-gray-500">
                {t("на сумму {sum}", { sum: t.money(stock.value) })}
                {reservedTotal > 0 && <> · {t("в резерве {qty}", { qty: formatQty(reservedTotal) })}</>}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <ButtonLink href={`/supplier/income?q=${encodeURIComponent(product.name)}`}>{t("+ Приход")}</ButtonLink>
              {baseUnit && <ButtonLink href={`/supplier/stock/${baseUnit.id}`} variant="secondary">{t("Журнал склада")}</ButtonLink>}
            </div>
          </div>
          {units.length > 0 && (
            <details className="group mt-4 border-t border-gray-100 pt-3">
              <summary className={summaryButton}>{t("Испортилось, потерялось или пересчитал")}</summary>
              <div className="mt-3">
                <StockForm units={units.map((u) => ({ id: u.id, label: u.label }))} />
              </div>
            </details>
          )}
        </Card>
      <ProductCardForm
        productId={product.id}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        photos={product.photoPaths}
        units={units}
        defaults={{
          name: product.name,
          description: product.description ?? "",
          brand: product.brand ?? "",
          sku: product.sku ?? "",
          categoryId: product.categoryId ?? "",
          weightKg: product.weightKg?.toString() ?? "",
          attributes: attributesToText(product.attributes),
          isAvailable: product.isAvailable,
          allowReplacement: product.allowReplacement,
        }}
      />
      {/* История цен свёрнута: нужна редко, карточка короче. «Журнал склада» — одна кнопка в блоке остатка */}
      <details className="group mt-4 rounded-2xl bg-surface p-4 shadow-sm ring-1 ring-gray-200" data-testid="price-history">
        <summary className={summaryButton}>{t("История цен")}</summary>
        <ul className="mt-3 space-y-3">
          {product.units.map((u) => (
            <li key={u.id}>
              <b className="text-[15px]">{t(unitName(u))}</b>
              {u.priceHistory.length === 0 && <div className="text-sm text-gray-600">{t("Цена не менялась")}</div>}
              {u.priceHistory.map((h) => (
                <div key={h.id} className="text-sm text-gray-700">
                  <span className="text-gray-500">{t.dateTime(h.createdAt)}</span>
                  {" · "}
                  {!h.newPrice
                    ? t("цену убрали")
                    : h.oldPrice
                      ? t("цена стала {new} (была {old})", { new: t.money(h.newPrice), old: t.money(h.oldPrice) })
                      : t("цена {new}", { new: t.money(h.newPrice) })}
                </div>
              ))}
            </li>
          ))}
        </ul>
      </details>
      {/* Удаление — внизу, отдельной заметной кнопкой с рамкой (а не текстом в шапке) */}
      <Card className="mt-4" data-testid="product-archive">
        <form action={toggleArchiveProductAction} className="flex flex-wrap items-center justify-between gap-3">
          <input type="hidden" name="productId" value={product.id} />
          <p className="min-w-0 flex-1 text-sm text-gray-600">
            {product.archivedAt ? t("Товар удалён из каталога: магазины его не видят.") : t("Магазины перестанут видеть товар. История заказов и остатков сохранится.")}
          </p>
          <SubmitButton
            variant={product.archivedAt ? "secondary" : "dangerSoft"}
            className="w-full sm:w-auto"
            confirm={product.archivedAt ? undefined : "Удалить товар из каталога? История заказов и остатков сохранится."}
          >
            {product.archivedAt ? "Вернуть в каталог" : "Удалить из каталога"}
          </SubmitButton>
        </form>
      </Card>
    </>
  );
}
