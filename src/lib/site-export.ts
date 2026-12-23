import "server-only";
import type { Prisma, OrderStatus } from "@/generated/prisma/client";
import { requireActiveSupplier, requireShopOwner, requireShop, requireSuperAdmin } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { db } from "@/lib/db";
import { ordersSheet, reportSheets, shopExportSheets, supplierExportSheets } from "@/lib/exports";
import { buildReport } from "@/lib/reports";
import { ORDER_STATUS_LABEL, orderStatusFilter } from "@/lib/order-core";
import { parsePeriod, periodRange } from "@/lib/report-core";
import type { Sheet } from "@/lib/xlsx";
import { actPeriod, actSheets, buildAct } from "@/lib/act";
import { REPORT_KINDS, supplierReportSheets } from "@/lib/report-export";

// П7: выгрузка сайта в Excel — /api/export/{supplier|shop|admin}/{orders|debts|report|catalog}?…
// Параметры те же, что у страниц списков и отчётов. Права — по текущему входу.
// Общая для скачивания (/api/export) и отправки файла в чат бота (сайт внутри Telegram).
export async function siteExportSheets(scope: string, kind: string, sp: URLSearchParams): Promise<Sheet[] | null> {
  const str = (k: string) => sp.get(k) ?? "";
  const t = await getT();
  const range = () => periodRange(parsePeriod(str("period") || undefined), new Date(), { from: str("from") || undefined, to: str("to") || undefined });
  const status = str("status");
  const ordersWhere: Prisma.OrderWhereInput = { status: orderStatusFilter(status || "all") };

  const q = { status, period: str("period"), from: str("from"), to: str("to") };
  if (scope === "supplier") {
    const ctx = await requireActiveSupplier();
    if ((REPORT_KINDS as readonly string[]).includes(kind)) return supplierReportSheets(ctx.supplier.id, kind, sp, t);
    if (kind === "act") {
      const { fromStr, toStr } = actPeriod(Object.fromEntries(sp));
      const act = await buildAct(ctx.supplier.id, str("shop"), fromStr, toStr);
      return act && actSheets(act, fromStr, toStr, ctx.supplier.displayName, t);
    }
    return supplierExportSheets(ctx.supplier.id, kind, q, t);
  }
  if (scope === "shop") {
    const ctx = kind === "orders" ? await requireShop() : await requireShopOwner();
    if (kind === "act") {
      const { fromStr, toStr } = actPeriod(Object.fromEntries(sp));
      const [act, supplier] = await Promise.all([buildAct(str("supplier"), ctx.shop.id, fromStr, toStr), db.supplier.findUnique({ where: { id: str("supplier") }, select: { displayName: true } })]);
      return act && supplier && actSheets(act, fromStr, toStr, supplier.displayName, t);
    }
    return shopExportSheets(ctx.shop.id, kind, q, t);
  }
  if (scope === "admin") {
    await requireSuperAdmin();
    if (kind === "orders") return [await ordersSheet({ ...ordersWhere, ...(str("supplier") && { supplierId: str("supplier") }) }, t, { shop: true, supplier: true })];
    if (kind === "report") {
      return reportSheets(
        await buildReport({
          ...range(),
          supplierId: str("supplier") || undefined,
          territoryId: str("territory") || undefined,
          shopId: str("shop") || undefined,
          productId: str("product") || undefined,
          status: status in ORDER_STATUS_LABEL ? (status as OrderStatus) : undefined,
        }),
        t,
        true,
      );
    }
  }
  return null;
}
