import { notFound } from "next/navigation";
import { Phone } from "lucide-react";
import { Card, cn } from "@/components/ui";
import { CrumbName } from "@/components/shell/crumb-name";
import { DebtPaymentForm } from "@/components/orders/finance-forms";
import { DebtTag, TONE } from "@/components/supplier/debt";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { accountState } from "@/lib/accounts";
import { debtTone } from "@/lib/finance-core";
import { formatPhone } from "@/lib/phone";
import { getT } from "@/lib/i18n/server";

// «Принять оплату», шаг 2 из 2: сколько должен магазин и одна кнопка «Принять оплату»
export default async function PayShopPage({ params }: PageProps<"/supplier/pay/[shopId]">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const { shopId } = await params;
  const [shop, state] = await Promise.all([db.shop.findUnique({ where: { id: shopId } }), accountState(db, shopId, ctx.supplier.id)]);
  if (!shop || !state.account) notFound();
  const { balance, aging } = state;
  const overdue = aging?.overdueAmount ?? 0;
  const tone = debtTone(balance, overdue);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });
  return (
    <div className="mx-auto max-w-lg space-y-4">
      <CrumbName name={shop.name} />
      <div className="flex items-center gap-2">
        <h1 className="min-w-0 flex-1 truncate text-xl font-semibold">{shop.name}</h1>
        <a href={`tel:${shop.phone}`} className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-surface px-3 text-sm text-gray-700 ring-1 ring-gray-200" aria-label={t("Позвонить")}>
          <Phone className="size-4" aria-hidden />
          <span className="hidden min-[400px]:inline">{formatPhone(shop.phone)}</span>
        </a>
      </div>
      <div className={cn("rounded-2xl p-4 ring-1", TONE[tone].soft)} data-testid="pay-debt">
        <div className="text-sm font-medium opacity-80">{balance > 0 ? t("Должен вам") : balance < 0 ? t("Предоплата у вас") : t("Долга нет")}</div>
        <div className="mt-0.5 text-3xl font-bold tabular-nums">{t.money(Math.abs(balance))}</div>
        {balance > 0 && (
          <DebtTag
            state={{ shopId, balance, overdueAmount: overdue, dueDate: aging?.dueDate ?? null, overdueDays: aging?.overdueDays ?? 0, tone }}
            t={t}
            className="mt-2"
          />
        )}
      </div>
      <Card data-testid="pay-form">
        <h2 className="mb-3 text-base font-semibold">{t("Сколько принесли?")}</h2>
        <DebtPaymentForm shopId={shop.id} today={today} balance={balance} overdueAmount={overdue} />
      </Card>
    </div>
  );
}
