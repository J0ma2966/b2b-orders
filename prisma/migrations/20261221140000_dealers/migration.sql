-- CreateEnum
CREATE TYPE "DealerDebtOwner" AS ENUM ('FACTORY', 'DEALER');

-- AlterTable
ALTER TABLE "Supplier" ADD COLUMN     "dealerDebt" "DealerDebtOwner";

-- CreateTable
CREATE TABLE "Dealer" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "markupPercent" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Dealer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Dealer_userId_idx" ON "Dealer"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Dealer_supplierId_userId_key" ON "Dealer"("supplierId", "userId");

-- AddForeignKey
ALTER TABLE "Dealer" ADD CONSTRAINT "Dealer_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dealer" ADD CONSTRAINT "Dealer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

