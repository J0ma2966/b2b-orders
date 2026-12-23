import Link from "next/link";
import { notFound } from "next/navigation";
import { ExportBar } from "@/components/ui/export-link";
import { ActView } from "@/components/act/act-view";
import { db } from "@/lib/db";
import { requireShopOwner } from "@/lib/auth/current";
import { actPeriod, buildAct } from "@/lib/act";
import { getT } from "@/lib/i18n/server";

// Акт сверки глазами магазина: сколько вы должны поставщику, итог за период и операции по дням
export default async function ShopActPage({
  params,
  searchParams,
}: PageProps<"/shop/act/[supplierId]">) {
  const [ctx, t] = await Promise.all([requireShopOwner(), getT()]);
  const { supplierId } = await params;
  const { period, fromStr, toStr } = actPeriod(await searchParams);
  const [supplier, act] = await Promise.all([
    db.supplier.findUnique({ where: { id: supplierId } }),
    buildAct(supplierId, ctx.shop.id, fromStr, toStr),
  ]);
  if (!supplier || !act) notFound();
  return (
    <>
      <Link
        href="/shop/debts"
        className="mb-3 inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-surface px-3.5 text-[15px] font-semibold ring-1 ring-black/10"
      >
        ← {t("Задолженность")}
      </Link>
      <ActView
        t={t}
        act={act}
        side="shop"
        name={supplier.displayName}
        phone={supplier.phone}
        period={period}
        fromStr={fromStr}
        toStr={toStr}
        base={`/shop/act/${supplierId}`}
        orderHref={(id) => `/shop/orders/${id}`}
      >
        <ExportBar
          href={`/api/export/shop/act?supplier=${supplierId}&period=custom&from=${fromStr}&to=${toStr}`}
          hint="В файле — все операции за этот период"
        />
      </ActView>
    </>
  );
}
