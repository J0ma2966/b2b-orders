import { db } from "@/lib/db";

// Минимальная сумма заказа для всех районов поставщика (один лимит «Все районы»); null — без минимума
export async function setSupplierMin(supplierId: string, amount: number | null) {
  await db.minOrderLimit.deleteMany({ where: { supplierId } });
  if (amount === null) return;
  const l = await db.minOrderLimit.create({ data: { supplierId, name: "Все районы", amount } });
  await db.supplierTerritory.updateMany({ where: { supplierId }, data: { minOrderLimitId: l.id } });
}
