import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { db } from "@/lib/db";
import { supplierTermsForShop } from "@/lib/supplier-terms";
import { deliveryLine } from "@/lib/delivery-days";
import { Alert, EmptyState, PageHeader } from "@/components/ui";
import { SupplierSearchList } from "@/components/shop/supplier-search";
import { SupplierCard } from "@/components/supplier-card";
import { requireShop } from "@/lib/auth/current";
import { availableSuppliersForShop } from "@/lib/territory";
import { getT } from "@/lib/i18n/server";
import { SupportLink } from "@/components/support-link";


export default async function ShopSuppliersPage() {
  const t = await getT();
  const ctx = await requireShop();
  if (ctx.shop.isBlocked)
    return (
      <Alert tone="error">
        {t("Магазин заблокирован администратором платформы.")}{" "}
        <SupportLink topic="blocked" className="underline">{t("Написать в поддержку")}</SupportLink>
      </Alert>
    );
  const suppliers = await availableSuppliersForShop(ctx.shop.territoryId);
  const terms = await Promise.all(suppliers.map((s) => supplierTermsForShop(db, s.id, ctx.shop.territoryId)));
  return (
    <>
      <PageHeader
        title="Поставщики"
        subtitle="Доставляют по адресу вашего магазина"
        actions={<Link href="/shop/delivery-days" className="flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 text-sm font-semibold ring-1 ring-black/10"><CalendarDays className="size-4" aria-hidden />{t("Дни доставки")}</Link>}
      />
      {suppliers.length === 0 ? (
        <EmptyState>{t("Пока ни один поставщик не доставляет в ваш район.")}</EmptyState>
      ) : (
        <SupplierSearchList items={suppliers.map((s, i) => ({ id: s.id, text: `${s.displayName} ${s.description ?? ""}`, node: <SupplierCard s={s} delivery={deliveryLine(t, terms[i])} minOrder={terms[i].minOrderTotal !== null ? t("Мин. заказ {sum}", { sum: t.money(terms[i].minOrderTotal) }) : t("Без минимума")} /> }))} />
      )}
    </>
  );
}
