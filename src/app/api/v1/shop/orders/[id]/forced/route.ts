import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { decideForcedRequest } from "@/lib/orders";
import { shopAuth } from "@/lib/api/auth";
import { api, readBody, tOf } from "@/lib/api/http";
import { idempotent } from "@/lib/api/idempotency";
import { orderView } from "@/lib/api/shop";

const schema = z.object({ decision: z.enum(["accept", "reject"]) });

// Ответ владельца магазина на обязательную продажу: accept — товары входят в заказ и он идёт
// дальше; reject — заказ отменяется целиком, резерв освобождается.
export const POST = api<RouteContext<"/api/v1/shop/orders/[id]/forced">>(async (req, { params }) => {
  const ctx = await shopAuth(req, { owner: true });
  const { id } = await params;
  const { decision } = await readBody(req, schema);
  return idempotent(req, ctx.user.id, async () => {
    const result = await decideForcedRequest(ctx.shop.id, id, decision === "accept");
    await writeAudit({ entity: "Order", entityId: id, action: decision === "accept" ? "forced.accept" : "forced.reject", actorRole: "SHOP", shopId: ctx.shop.id });
    return { status: 200, body: { result, order: await orderView(ctx, id, tOf(req)) } };
  });
});
