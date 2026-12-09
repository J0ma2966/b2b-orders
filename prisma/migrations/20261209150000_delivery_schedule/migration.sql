-- AlterTable
ALTER TABLE "Supplier" ALTER COLUMN "orderCutoffHour" SET DEFAULT 17;

-- CreateTable
CREATE TABLE "DeliveryAssignment" (
    "supplierId" TEXT NOT NULL,
    "territoryId" TEXT NOT NULL,
    "courierId" TEXT NOT NULL,
    "weekdays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryAssignment_pkey" PRIMARY KEY ("supplierId","territoryId","courierId")
);

-- CreateIndex
CREATE INDEX "DeliveryAssignment_courierId_idx" ON "DeliveryAssignment"("courierId");

-- AddForeignKey
ALTER TABLE "DeliveryAssignment" ADD CONSTRAINT "DeliveryAssignment_courierId_fkey" FOREIGN KEY ("courierId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryAssignment" ADD CONSTRAINT "DeliveryAssignment_supplierId_territoryId_fkey" FOREIGN KEY ("supplierId", "territoryId") REFERENCES "SupplierTerritory"("supplierId", "territoryId") ON DELETE CASCADE ON UPDATE CASCADE;


-- Перенос: доставщик, уже закреплённый за районом, получает этот район с прежними днями
INSERT INTO "DeliveryAssignment" ("supplierId", "territoryId", "courierId", "weekdays")
SELECT st."supplierId", st."territoryId", st."courierId", st."deliveryWeekdays"
FROM "SupplierTerritory" st
WHERE st."courierId" IS NOT NULL;

-- Решение владельца 2026-12-09: всем поставщикам без времени приёма — заказы до 17:00
-- (у кого час уже задан, не меняется)
UPDATE "Supplier" SET "orderCutoffHour" = 17 WHERE "orderCutoffHour" IS NULL;
