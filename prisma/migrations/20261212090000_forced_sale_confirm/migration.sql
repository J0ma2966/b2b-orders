-- Обязательная продажа как встречный запрос: магазин подтверждает добавленные поставщиком позиции
ALTER TABLE "Order" ADD COLUMN "forcedRequestedAt" TIMESTAMP(3);
ALTER TABLE "OrderItem" ADD COLUMN "confirmedAt" TIMESTAMP(3);

-- Позиции, добавленные до этого изменения, считаются согласованными: старые заказы не останавливаются
UPDATE "OrderItem" SET "confirmedAt" = "createdAt" WHERE "kind" = 'FORCED';
