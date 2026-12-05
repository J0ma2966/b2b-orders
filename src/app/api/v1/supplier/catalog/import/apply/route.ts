import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { applyImport } from "@/lib/catalog-import";
import { parseImportTable } from "@/lib/catalog-import-core";
import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, readBody } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { planDto } from "@/lib/api/catalog-import";

const cell = z.union([z.string(), z.number(), z.null()]);
const schema = z.object({
  // payload из ответа POST /supplier/catalog/import без изменений
  payload: z.array(z.array(cell).max(20)).min(2).max(5001),
  fileName: z.string().trim().max(120).default(""),
});

// Шаг 2: применить проверенные строки — создать товары и единицы, поменять цены, оприходовать.
// Строки проверяются заново. Idempotency-Key обязателен: повтор не оприходует товар второй раз.
export const POST = api(async (req) => {
  const ctx = await supplierAuth(req);
  const body = await readBody(req, schema);
  const { rows } = parseImportTable(body.payload);
  if (rows.length === 0) throw new ApiError(422, "rejected", "В файле нет строк для загрузки");
  return idempotent(
    req,
    ctx.user.id,
    async () => {
      const plan = await applyImport(ctx.supplier.id, rows, body.fileName);
      await writeAudit({
        entity: "Supplier",
        entityId: ctx.supplier.id,
        action: "catalog.import",
        actorRole: ctx.actorRole,
        supplierId: ctx.supplier.id,
        comment: body.fileName,
        changes: [
          { field: "newProducts", old: null, new: plan.newProducts.length },
          { field: "newUnits", old: null, new: plan.newUnits.length },
          { field: "prices", old: null, new: plan.prices.length },
          { field: "incomes", old: null, new: plan.incomes.length },
        ],
      });
      return { status: 200, body: { done: true, plan: planDto(plan) } };
    },
    { required: true },
  );
});
