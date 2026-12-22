import Link from "next/link";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { LoadMore } from "@/components/ui/load-more";
import { TabButtons } from "@/components/ui/tab-buttons";
import { Media } from "@/components/orders/replacement-view";
import { ReturnedStatusForm } from "@/components/orders/replacement-forms";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { formatQty } from "@/lib/catalog";
import { shownFrom, SUPPLIER_STEP } from "@/lib/load-more";
import { RETURNED_FINAL, RETURNED_STATUS_COLOR, RETURNED_STATUS_LABEL } from "@/lib/replacement-core";
import type { ReturnedStatus } from "@/generated/prisma/enums";
import { getT } from "@/lib/i18n/server";

// Возвращённые товары (ТЗ п. 48–49): доставщик забрал старый товар при замене.
// Ждут решения → одна из трёх кнопок: «Годен — на склад», «Брак», «Списать». В остаток — только кнопкой.
const OPEN = (Object.keys(RETURNED_STATUS_LABEL) as ReturnedStatus[]).filter((s) => !RETURNED_FINAL.includes(s));

export default async function ReturnedPage({ searchParams }: PageProps<"/supplier/returned">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const sp = await searchParams;
  const tab = sp.tab === "done" ? "done" : "open";
  const shown = shownFrom(sp, SUPPLIER_STEP);
  const where = { supplierId: ctx.supplier.id, status: { in: tab === "open" ? OPEN : RETURNED_FINAL } };
  const [rows, total, openCount, doneCount] = await Promise.all([
    db.returnedItem.findMany({ where, include: { shop: true, order: true, replacement: true }, orderBy: { createdAt: tab === "open" ? "asc" : "desc" }, take: shown }),
    db.returnedItem.count({ where }),
    db.returnedItem.count({ where: { supplierId: ctx.supplier.id, status: { in: OPEN } } }),
    db.returnedItem.count({ where: { supplierId: ctx.supplier.id, status: { in: RETURNED_FINAL } } }),
  ]);
  const couriers = new Map((await db.user.findMany({ where: { id: { in: rows.map((r) => r.courierId).filter((x): x is string => !!x) } } })).map((u) => [u.id, u.fullName]));
  return (
    <>
      <PageHeader title="Возвращённые товары" subtitle={t("Доставщик забрал этот товар при замене. Проверьте и решите, что с ним делать")} />
      <TabButtons
        testId="returned-tabs"
        active={tab}
        tabs={[
          { key: "open", label: "Ждут решения", href: "/supplier/returned", count: openCount, urgent: true },
          { key: "done", label: "Решённые", href: "/supplier/returned?tab=done", count: doneCount },
        ]}
      />
      {rows.length === 0 ? (
        <EmptyState>{tab === "open" ? t("Всё решено — проверять нечего") : t("Решённых пока нет")}</EmptyState>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <Card key={r.id} data-testid="returned-item">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium">{r.productName}</div>
                  <div className="mt-0.5 text-[15px] font-semibold tabular-nums">{formatQty(r.qty)} {t(r.unitLabel)}</div>
                </div>
                <Badge color={RETURNED_STATUS_COLOR[r.status]}>{RETURNED_STATUS_LABEL[r.status]}</Badge>
              </div>
              <dl className="mt-2 space-y-1 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-gray-600">{t("Магазин")}</dt><dd className="text-right">{r.shop.name}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-gray-600">{t("Причина")}</dt><dd className="text-right">{t(r.reason)}</dd></div>
                {r.courierId && <div className="flex justify-between gap-3"><dt className="text-gray-600">{t("Забрал")}</dt><dd className="text-right">{t.person(couriers.get(r.courierId))}, {t.day(r.createdAt)}</dd></div>}
                {r.comment && <div className="flex justify-between gap-3"><dt className="text-gray-600">{t("Комментарий")}</dt><dd className="text-right">{t(r.comment)}</dd></div>}
              </dl>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <Link className="font-medium text-brand-700 underline" href={`/supplier/orders/${r.orderId}`}>{t("Заказ №{n}", { n: r.order.number })}</Link>
                {r.replacement && <Link className="font-medium text-brand-700 underline" href={`/supplier/replacements/${r.replacement.id}`}>{t("Замена №{n}", { n: r.replacement.number })}</Link>}
              </div>
              {(r.photoPaths.length > 0 || r.videoPaths.length > 0) && <div className="mt-2"><Media photos={r.photoPaths} videos={r.videoPaths} /></div>}
              {!RETURNED_FINAL.includes(r.status) && <ReturnedStatusForm id={r.id} current={r.status} />}
            </Card>
          ))}
        </div>
      )}
      <LoadMore shown={rows.length} total={total} basePath="/supplier/returned" params={{ tab: tab === "done" ? "done" : undefined }} step={SUPPLIER_STEP} />
    </>
  );
}
