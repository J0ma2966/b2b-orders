import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { checkout } from "@/lib/orders";
import { normalizePhone } from "@/lib/phone";
import { shopAuth } from "@/lib/api/auth";
import { ApiError, api, json, queryOf, readBody, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { cartView, ORDERS_PAGE_MAX, orderView, ordersView } from "@/lib/api/shop";

// Заказы магазина: ?filter=active|closed|all|СТАТУС, ?since= — изменившиеся с прошлой синхронизации
export const GET = api(async (req) => {
  const ctx = await shopAuth(req);
  const q = queryOf(req);
  return json(await ordersView(ctx, { filter: q.str("filter") ?? "all", since: q.date("since"), cursor: q.str("cursor"), limit: q.int("limit", 30, ORDERS_PAGE_MAX) }, tOf(req)));
});

const schema = z.object({
  supplierId: z.string().min(1),
  paymentMethod: z.enum(["CASH", "CARD", "TRANSFER"], { error: "Выберите способ оплаты" }),
  deliveryAddress: z.string().trim().min(1, "Укажите адрес доставки").max(500),
  contactName: z.string().trim().min(1, "Укажите контактное лицо").max(200),
  contactPhone: z.string().trim().min(1, "Укажите телефон"),
  deliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Неверная дата").optional(),
  comment: z.string().trim().max(2000).optional(),
  // Оформить только эти позиции корзины (id из GET /shop/cart); без поля — всю корзину
  itemIds: z.array(z.string()).max(500).optional(),
});

const invalid = (fields: Record<string, string[]>) => new ApiError(400, "validation_error", "Проверьте данные", undefined, fields);

// Оформление заказа из корзины поставщика. Обязателен заголовок Idempotency-Key: повтор запроса
// с тем же ключом вернёт уже оформленный заказ, а не создаст второй.
// 409 cart_changed — пока оформляли, изменились цены или остатки: корзина приведена к
// актуальному виду, изменения перечислены в error.changes; после подтверждения человеком
// отправьте оформление заново с новым ключом.
export const POST = api(async (req) => {
  const ctx = await shopAuth(req, { owner: true });
  const d = await readBody(req, schema);
  const t = tOf(req);
  const phone = normalizePhone(d.contactPhone);
  if (!phone) throw invalid({ contactPhone: ["Неверный номер телефона"] });
  let deliveryDate: Date | null = null;
  if (d.deliveryDate) {
    deliveryDate = new Date(`${d.deliveryDate}T00:00:00Z`);
    const today = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" }) + "T00:00:00Z");
    if (Number.isNaN(deliveryDate.getTime()) || deliveryDate < today) throw invalid({ deliveryDate: ["Дата не может быть в прошлом"] });
  }
  return idempotent(
    req,
    ctx.user.id,
    async () => {
      const result = await checkout(
        ctx.shop,
        d.supplierId,
        { paymentMethod: d.paymentMethod, comment: d.comment || undefined, deliveryAddress: d.deliveryAddress, contactName: d.contactName, contactPhone: phone, deliveryDate },
        d.itemIds && d.itemIds.length > 0 ? d.itemIds : undefined,
      );
      if (!result.placed) {
        throw new ApiError(409, "cart_changed", "Пока вы оформляли заказ, данные изменились. Корзина обновлена, проверьте её и оформите ещё раз:", undefined, undefined, {
          changes: result.changes.map((c) => t(c)),
          carts: await cartView(ctx, t, d.supplierId),
        });
      }
      await writeAudit({ entity: "Order", entityId: result.orderId, action: "place", actorRole: "SHOP", shopId: ctx.shop.id, supplierId: d.supplierId });
      return { status: 201, body: { order: await orderView(ctx, result.orderId, t), bonusNotes: result.bonusNotes.map((n) => t(n)) } };
    },
    { required: true },
  );
});
