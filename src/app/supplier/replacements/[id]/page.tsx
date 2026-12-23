import { CrumbName } from "@/components/shell/crumb-name";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { Badge, Card, PageHeader } from "@/components/ui";
import { Media } from "@/components/orders/replacement-view";
import { AssignReplacementForm, CreditReplacementForm, DecideReplacementForm } from "@/components/orders/replacement-forms";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { formatQty } from "@/lib/catalog";
import { REPLACEMENT_STATUS_COLOR, REPLACEMENT_STATUS_LABEL } from "@/lib/replacement-core";
import { getT } from "@/lib/i18n/server";
import { lineTotal } from "@/lib/order-core";
import { delivererWhere } from "@/lib/supplier-roles";

// Заявка на замену: что просит магазин → одно решение тремя крупными кнопками.
// Пустые поля не показываем — только то, что есть.
export default async function SupplierReplacementPage({ params }: PageProps<"/supplier/replacements/[id]">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const { id } = await params;
  const r = await db.replacement.findUnique({ where: { id }, include: { shop: true, order: true, orderItem: true, courier: true, newOrder: true, productUnit: true } });
  if (!r || r.supplierId !== ctx.supplier.id) notFound();
  const [couriers, orders] = await Promise.all([
    db.supplierMember.findMany({ where: { supplierId: ctx.supplier.id, ...delivererWhere }, include: { user: true } }),
    db.order.findMany({ where: { supplierId: ctx.supplier.id, shopId: r.shopId, status: { in: ["PLACED", "ACCEPTED", "ASSEMBLING", "READY", "ASSIGNED"] } }, orderBy: { placedAt: "desc" } }),
  ]);
  const available = Number(r.productUnit.physicalQty) - Number(r.productUnit.reservedQty);
  const credit = t.money(lineTotal(Number(r.orderItem.price), Number(r.qty)));
  const facts: [string, string | null][] = [
    ["Причина", t(r.reason)],
    ["Комментарий магазина", r.comment],
    ["Ваш ответ", r.decisionComment],
    ["Везёт", r.courier ? t.person(r.courier.fullName) : r.newOrder ? t("вместе с заказом №{n}", { n: r.newOrder.number }) : null],
    ["Выполнена", r.completedAt ? t.day(r.completedAt) : null],
    ["Зачтено в баланс", r.creditedAmount ? t.money(r.creditedAmount) : null],
  ];
  return (
    <>
      <CrumbName name={t("Замена №{n}", { n: r.number })} />
      <PageHeader title={t("Замена №{n}", { n: r.number })} subtitle={<Badge color={REPLACEMENT_STATUS_COLOR[r.status]}>{REPLACEMENT_STATUS_LABEL[r.status]}</Badge>} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3" data-testid="replacement-ask">
          <div className="text-sm text-gray-600">{t("Магазин просит заменить")}</div>
          <div>
            <div className="text-lg font-semibold">{r.productName}</div>
            <div className="text-[15px] font-semibold tabular-nums">{formatQty(r.qty)} {t(r.unitLabel)}</div>
          </div>
          <dl className="space-y-2 text-[15px]">
            {facts.filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3">
                <dt className="text-gray-600">{t(k)}</dt>
                <dd className="text-right font-medium">{v}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-3">
              <dt className="text-gray-600">{t("Заявка")}</dt>
              <dd className="text-right font-medium">{t.day(r.createdAt)}</dd>
            </div>
          </dl>
          <Media photos={r.photoPaths} videos={r.videoPaths} />
          <div className="grid gap-2 sm:grid-cols-2">
            <Link href={`/supplier/shops/${r.shopId}`} className="flex min-h-11 items-center justify-center gap-1 rounded-xl bg-surface px-2 text-sm font-semibold ring-1 ring-gray-300">
              <span>{r.shop.name}</span><ChevronRight className="size-4 shrink-0" aria-hidden />
            </Link>
            <Link href={`/supplier/orders/${r.orderId}`} className="flex min-h-11 items-center justify-center gap-1 rounded-xl bg-surface px-2 text-sm font-semibold ring-1 ring-gray-300">
              {t("Заказ №{n}", { n: r.order.number })}<ChevronRight className="size-4 shrink-0" aria-hidden />
            </Link>
          </div>
        </Card>
        <div className="space-y-4">
          {r.status === "NEW" && (
            <Card>
              <h2 className="mb-1 text-base font-bold">{t("Ваше решение")}</h2>
              <p className={available >= Number(r.qty) ? "mb-3 text-sm text-gray-600" : "mb-3 text-sm font-medium text-red-700"}>
                {available >= Number(r.qty)
                  ? t("На складе: {qty} {unit} — хватит на замену.", { qty: formatQty(available), unit: t(r.unitLabel) })
                  : t("На складе: {qty} {unit} — на замену не хватает. Можно зачесть деньгами.", { qty: formatQty(Math.max(0, available)), unit: t(r.unitLabel) })}
              </p>
              <DecideReplacementForm id={r.id} credit={credit} canReplace={available >= Number(r.qty)} />
            </Card>
          )}
          {(r.status === "APPROVED" || r.status === "ASSIGNED") && (
            <>
              <Card>
                <h2 className="mb-3 text-base font-bold">{t(r.status === "ASSIGNED" ? "Кто везёт замену" : "Кто отвезёт замену")}</h2>
                <AssignReplacementForm
                  id={r.id}
                  couriers={couriers.map((c) => ({ id: c.userId, name: c.user.fullName }))}
                  orders={orders.map((o) => ({ id: o.id, label: t("Заказ №{n}", { n: o.number }) }))}
                />
              </Card>
              <Card>
                <h2 className="mb-3 text-base font-bold">{t("Или зачесть деньгами")}</h2>
                <CreditReplacementForm id={r.id} amount={credit} />
              </Card>
            </>
          )}
        </div>
      </div>
    </>
  );
}
