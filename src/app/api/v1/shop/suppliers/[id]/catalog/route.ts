import { shopAuth } from "@/lib/api/auth";
import { api, json, queryOf, tOf } from "@/lib/api/http";
import { CATALOG_PAGE_MAX, catalogView, requireSupplierForShop, shopNotBlocked } from "@/lib/api/shop";

// Каталог поставщика: первая загрузка — страницами целиком, дальше — только изменения (?since=)
export const GET = api<RouteContext<"/api/v1/shop/suppliers/[id]/catalog">>(async (req, { params }) => {
  const ctx = await shopAuth(req);
  shopNotBlocked(ctx);
  const supplier = await requireSupplierForShop(ctx, (await params).id);
  const q = queryOf(req);
  return json(
    await catalogView(
      ctx,
      supplier,
      { since: q.date("since"), cursor: q.str("cursor"), limit: q.int("limit", 200, CATALOG_PAGE_MAX), q: q.str("q"), categoryId: q.str("categoryId") },
      tOf(req),
    ),
  );
});
