"use server";
import { isRepeat, REPEATED } from "@/lib/once";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { writeAudit } from "@/lib/audit";
import { applyStock, lockStockUnits, StockError } from "@/lib/stock";
import { formatQty, parseAmount } from "@/lib/catalog";
import { incomeQty, unitShort } from "@/lib/stock-view";
import { success, type FormState } from "@/lib/forms";

// «Приход» одним списком: в каждой строке коробки и/или штуки, одна кнопка сохраняет все строки сразу
export async function saveIncomeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (isRepeat(formData)) return REPEATED;
  const ctx = await requireActiveSupplier();
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 200) || null;
  const ids = [...new Set(formData.getAll("unitId").map(String))];
  if (ids.length === 0) return { error: "Впишите количество хотя бы у одного товара" };
  const units = await db.productUnit.findMany({
    where: { id: { in: ids }, baseUnitId: null, product: { supplierId: ctx.supplier.id } },
    include: { product: { select: { name: true } }, linkedUnits: true },
  });
  const rows: { unit: (typeof units)[number]; qty: number; note: string }[] = [];
  for (const id of ids) {
    const unit = units.find((u) => u.id === id);
    if (!unit) return { error: "Товар не найден" };
    const box = unit.linkedUnits.filter((u) => u.baseQty).sort((a, b) => Number(b.baseQty) - Number(a.baseQty))[0];
    const boxes = parseAmount(String(formData.get(`box_${id}`) ?? ""));
    const pieces = parseAmount(String(formData.get(`qty_${id}`) ?? ""));
    if (Number.isNaN(boxes) || Number.isNaN(pieces)) return { error: `«${unit.product.name}»: количество — число` };
    const qty = incomeQty(boxes, pieces, box ? Number(box.baseQty) : null);
    if (Number.isNaN(qty) || qty > 10_000_000) return { error: `«${unit.product.name}»: неверное количество` };
    if (qty <= 0) continue;
    const note = boxes && box ? `${formatQty(boxes)} ${unitShort(box)}${pieces ? ` + ${formatQty(pieces)} ${unitShort(unit)}` : ""}` : "";
    rows.push({ unit, qty, note });
  }
  if (rows.length === 0) return { error: "Впишите количество хотя бы у одного товара" };
  try {
    await db.$transaction(async (tx) => {
      await lockStockUnits(tx, rows.map((r) => r.unit.id));
      for (const r of rows) {
        const why = [reason, r.note].filter(Boolean).join(" · ") || "Приход";
        const after = await applyStock(tx, { unitId: r.unit.id, type: "INCOME", qty: r.qty, reason: why });
        await writeAudit(
          {
            entity: "ProductUnit",
            entityId: r.unit.id,
            action: "stock.income",
            actorRole: ctx.membership.role === "OWNER" ? "SUPPLIER_OWNER" : "SUPPLIER_ADMIN",
            supplierId: ctx.supplier.id,
            comment: why,
            changes: [{ field: "physicalQty", old: Number(r.unit.physicalQty), new: after.physical }],
          },
          tx,
        );
      }
    });
  } catch (e) {
    if (e instanceof StockError) return { error: e.message };
    throw e;
  }
  revalidatePath("/supplier/income");
  revalidatePath("/supplier/catalog", "layout");
  return success(`Приход сохранён, позиций: ${rows.length}`);
}
