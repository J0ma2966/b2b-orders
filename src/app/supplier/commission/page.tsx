import { EmptyState, PageHeader } from "@/components/ui";
import { InvoiceList } from "@/components/commission/invoice-list";
import { requireSupplier } from "@/lib/auth/current";
import { supplierCommissionDebt } from "@/lib/commission-invoices";
import { db } from "@/lib/db";
import { getT } from "@/lib/i18n/server";

// А1: счета платформы на комиссию и долг поставщика перед платформой
export default async function SupplierCommissionPage() {
  const [ctx, t] = await Promise.all([requireSupplier(["OWNER", "ADMIN"]), getT()]);
  const [rows, debt] = await Promise.all([
    db.commissionInvoice.findMany({ where: { supplierId: ctx.supplier.id }, orderBy: { period: "desc" }, take: 60 }),
    supplierCommissionDebt(ctx.supplier.id),
  ]);
  const rate = ctx.supplier.commissionRate;
  return (
    <>
      <PageHeader title="Комиссия платформы" />
      <div className={debt > 0 ? "mb-3 rounded-2xl bg-red-50 p-4 text-red-700 ring-1 ring-red-200" : "mb-3 rounded-2xl bg-emerald-50 p-4 text-emerald-800 ring-1 ring-emerald-200"} data-testid="commission-debt">
        <div className="text-sm font-medium">{debt > 0 ? t("К оплате платформе") : t("Долга перед платформой нет")}</div>
        <div className="text-3xl font-bold tabular-nums">{t.money(debt)}</div>
        {rate !== null && <div className="mt-1 text-sm">{t("ставка {rate}%", { rate: rate.toString() })}</div>}
      </div>
      <p className="mb-4 px-1 text-[15px] leading-snug text-gray-600">{t("Счёт выставляется 1-го числа за прошлый месяц по полученным заказам. Оплата — вне платформы, администратор отмечает её здесь.")}</p>
      {rows.length === 0 ? <EmptyState>{t("Счетов пока нет")}</EmptyState> : <InvoiceList rows={rows} />}
    </>
  );
}
