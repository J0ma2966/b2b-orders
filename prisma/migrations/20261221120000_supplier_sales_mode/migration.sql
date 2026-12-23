-- CreateEnum
CREATE TYPE "SalesMode" AS ENUM ('SELF', 'COURIERS', 'DEALERS');

-- AlterTable
ALTER TABLE "Supplier" ADD COLUMN     "salesMode" "SalesMode";

