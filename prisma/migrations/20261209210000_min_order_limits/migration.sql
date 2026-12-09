-- Минимальная сумма заказа по районам: лимиты поставщика и привязка районов к ним

-- CreateTable
CREATE TABLE "MinOrderLimit" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MinOrderLimit_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MinOrderLimit_amount_positive" CHECK ("amount" > 0)
);

-- AlterTable
ALTER TABLE "SupplierTerritory" ADD COLUMN     "minOrderLimitId" TEXT;

-- CreateIndex
CREATE INDEX "MinOrderLimit_supplierId_idx" ON "MinOrderLimit"("supplierId");

-- CreateIndex
CREATE INDEX "SupplierTerritory_minOrderLimitId_idx" ON "SupplierTerritory"("minOrderLimitId");

-- AddForeignKey
ALTER TABLE "SupplierTerritory" ADD CONSTRAINT "SupplierTerritory_minOrderLimitId_fkey" FOREIGN KEY ("minOrderLimitId") REFERENCES "MinOrderLimit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MinOrderLimit" ADD CONSTRAINT "MinOrderLimit_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Перенос: у кого была одна общая минимальная сумма, получает лимит «Все районы» с этой суммой,
-- и в него входят все его районы — магазины видят тот же минимум, что и раньше.
INSERT INTO "MinOrderLimit" ("id", "supplierId", "name", "amount")
SELECT 'mol' || md5(s."id" || clock_timestamp()::text), s."id", 'Все районы', s."minOrderTotal"
FROM "Supplier" s
WHERE s."minOrderTotal" IS NOT NULL AND s."minOrderTotal" > 0;

UPDATE "SupplierTerritory" st SET "minOrderLimitId" = l."id"
FROM "MinOrderLimit" l
WHERE l."supplierId" = st."supplierId";

-- Общая минимальная сумма поставщика больше не используется
ALTER TABLE "Supplier" DROP COLUMN "minOrderTotal";
