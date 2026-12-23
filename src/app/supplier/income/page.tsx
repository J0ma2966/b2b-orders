import Link from "next/link";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { FilterBar } from "@/components/ui/filter-bar";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { formatQty, unitName } from "@/lib/catalog";
import { fileUrl } from "@/lib/storage-url";
import { getT } from "@/lib/i18n/server";
import { stockParts, stockText, unitShort, type StockUnit } from "@/lib/stock-view";
import { IncomeForm, type IncomeRow } from "./income-form";

const LIMIT = 300;

// «Приход»: все товары одним списком — вписал, сколько пришло, и одна кнопка «Сохранить приход»
export default async function IncomePage({ searchParams }: PageProps<"/supplier/income">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const [units, recent] = await Promise.all([
    db.productUnit.findMany({
      where: { baseUnitId: null, product: { supplierId: ctx.supplier.id, archivedAt: null, ...(q && { name: { contains: q, mode: "insensitive" } }) } },
      include: { product: { select: { name: true, photoPaths: true } }, linkedUnits: true },
      orderBy: [{ product: { name: "asc" } }, { sortOrder: "asc" }],
      take: LIMIT,
    }),
    db.stockMovement.findMany({
      where: { type: "INCOME", productUnit: { product: { supplierId: ctx.supplier.id } } },
      include: { productUnit: { include: { product: { select: { name: true } } } } },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
  ]);
  const view = (u: (typeof units)[number]): StockUnit => ({
    id: u.id,
    kind: u.kind,
    customName: u.customName,
    price: u.price === null ? null : Number(u.price),
    physical: Number(u.physicalQty),
    reserved: Number(u.reservedQty),
    baseUnitId: u.baseUnitId,
    baseQty: u.baseQty === null ? null : Number(u.baseQty),
    isActive: u.isActive,
    lowStockThreshold: null,
  });
  const rows: IncomeRow[] = units.map((u) => {
    const box = u.linkedUnits.filter((l) => l.baseQty).sort((a, b) => Number(b.baseQty) - Number(a.baseQty))[0];
    const base = view(u);
    const all = [base, ...u.linkedUnits.map((l) => ({ ...view(l as typeof u), physical: 0, reserved: 0 }))];
    return {
      id: u.id,
      name: u.product.name,
      unit: unitShort(u),
      photo: fileUrl(u.product.photoPaths[0]) ?? null,
      now: stockText(stockParts(base, all), t),
      box: box ? { unit: unitShort(box), ratio: Number(box.baseQty) } : null,
      multi: units.filter((x) => x.productId === u.productId).length > 1 ? unitName(u) : null,
    };
  });
  return (
    <>
      <PageHeader title="Приход" subtitle="Впишите, сколько пришло, и сохраните одной кнопкой" />
      <FilterBar q={q} placeholder="Товар" />
      {rows.length === 0 ? (
        <EmptyState>{q ? t("Ничего не найдено") : t("Каталог пуст. Добавьте первый товар.")}</EmptyState>
      ) : (
        <IncomeForm rows={rows} key={q} />
      )}
      {units.length === LIMIT && <p className="mt-2 text-xs text-gray-500">{t("Показаны первые {n} товаров — найдите нужный поиском", { n: LIMIT })}</p>}
      <Card className="mt-6">
        <h2 className="mb-3 font-semibold">{t("Последние приходы")}</h2>
        {recent.length === 0 ? (
          <p className="text-sm text-gray-500">{t("Приходов ещё не было")}</p>
        ) : (
          <ul className="divide-y divide-gray-100 text-sm" data-testid="income-recent">
            {recent.map((m) => (
              <li key={m.id} className="flex items-baseline justify-between gap-3 py-2">
                <span className="min-w-0">
                  <Link href={`/supplier/stock/${m.productUnitId}`} className="font-medium hover:underline">{m.productUnit.product.name}</Link>
                  <span className="block text-xs text-gray-500">{t.dateTime(m.createdAt)}{m.reason ? ` · ${t(m.reason)}` : ""}</span>
                </span>
                <b className="shrink-0 whitespace-nowrap text-emerald-700 tabular-nums">+{formatQty(m.physicalDelta)} {t(unitShort(m.productUnit))}</b>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
