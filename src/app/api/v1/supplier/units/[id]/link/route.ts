import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { setUnitLink } from "@/lib/unit-links";
import { supplierAuth } from "@/lib/api/auth";
import { api, json, readBody, tOf } from "@/lib/api/http";
import { ownUnit, productView } from "@/lib/api/supplier-catalog";

const schema = z.object({
  // Базовая единица того же товара (например, штука); null — убрать связь
  baseUnitId: z.string().min(1).nullable(),
  // Сколько базовых единиц в одной этой (коробка = 12 штук → 12)
  ratio: z.number().positive("Сколько базовых единиц в одной — число больше нуля").max(1_000_000).nullable().optional(),
}).refine((d) => d.baseUnitId === null || (d.ratio ?? 0) > 0, { path: ["ratio"], message: "Сколько базовых единиц в одной — число больше нуля" });

// Связь «коробка = N штук»: остаток ведётся в базовой единице, а эта единица продаётся из него.
// Запрос задаёт итог, его можно повторять.
export const PUT = api<RouteContext<"/api/v1/supplier/units/[id]/link">>(async (req, { params }) => {
  const ctx = await supplierAuth(req);
  const { id } = await params;
  const body = await readBody(req, schema);
  const unit = await ownUnit(ctx, id);
  const ratio = body.baseUnitId ? body.ratio! : null;
  const r = await setUnitLink(ctx.supplier.id, id, body.baseUnitId ? { baseUnitId: body.baseUnitId, ratio: ratio! } : null);
  if (r.changed) {
    await writeAudit({ entity: "ProductUnit", entityId: id, action: "unit.link", actorRole: ctx.actorRole, supplierId: ctx.supplier.id, changes: [{ field: "baseQty", old: r.before ?? null, new: ratio }] });
  }
  return json({ changed: r.changed, product: await productView(ctx, unit.productId, tOf(req)) });
});
