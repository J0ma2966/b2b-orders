import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { T } from "@/lib/i18n/core";
import { fileUrl } from "@/lib/storage-url";
import { allowsFraction, RECEIVED } from "@/lib/order-core";
import { replaceableQty } from "@/lib/replacements";
import { REPLACEMENT_REASONS, REPLACEMENT_STATUS_LABEL } from "@/lib/replacement-core";
import type { ShopAuth } from "./auth";
import { ApiError } from "./http";

// Заявки магазина на замену товара (брак, срок годности…) для мобильного API

const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
const files = (paths: string[]) => paths.map((p) => fileUrl(p)!);

type Row = Prisma.ReplacementGetPayload<{ include: { order: { select: { number: true } }; supplier: { select: { displayName: true } } } }>;

function replacementDto(r: Row, t: T) {
  return {
    id: r.id,
    number: r.number,
    // NEW — на рассмотрении, APPROVED — согласована, REJECTED — отклонена, ASSIGNED — передана доставщику,
    // DONE — выполнена, CREDITED — зачтена в баланс, CANCELLED — отменена магазином
    status: r.status,
    statusText: t(REPLACEMENT_STATUS_LABEL[r.status]),
    supplierId: r.supplierId,
    supplierName: r.supplier.displayName,
    orderId: r.orderId,
    orderNumber: r.order.number,
    orderItemId: r.orderItemId,
    productName: r.productName,
    unitLabel: t(r.unitLabel),
    qty: Number(r.qty),
    reason: r.reason,
    reasonText: t(r.reason),
    comment: r.comment,
    photos: files(r.photoPaths),
    videos: files(r.videoPaths),
    decisionComment: r.decisionComment,
    creditedAmount: r.creditedAmount === null ? null : Number(r.creditedAmount),
    canCancel: r.status === "NEW",
    createdAt: iso(r.createdAt),
    decidedAt: iso(r.decidedAt),
    completedAt: iso(r.completedAt),
    updatedAt: iso(r.updatedAt),
  };
}

const include = { order: { select: { number: true } }, supplier: { select: { displayName: true } } } as const;

export const REPLACEMENTS_PAGE_MAX = 100;

// Заявки магазина, новые сверху. since — изменившиеся с прошлой синхронизации (решение поставщика, выполнение)
export async function replacementsView(ctx: ShopAuth, opts: { since?: Date; cursor?: string; limit: number }, t: T) {
  const serverTime = new Date();
  const rows = await db.replacement.findMany({
    where: { shopId: ctx.shop.id, ...(opts.since && { updatedAt: { gt: opts.since } }) },
    include,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: opts.limit + 1,
    ...(opts.cursor && { cursor: { id: opts.cursor }, skip: 1 }),
  });
  const page = rows.slice(0, opts.limit);
  return {
    serverTime: serverTime.toISOString(),
    replacements: page.map((r) => replacementDto(r, t)),
    nextCursor: rows.length > opts.limit ? page[page.length - 1].id : null,
  };
}

export async function replacementView(ctx: ShopAuth, id: string, t: T) {
  const r = await db.replacement.findUnique({ where: { id }, include });
  if (!r || r.shopId !== ctx.shop.id) throw new ApiError(404, "not_found", "Заявка не найдена");
  return replacementDto(r, t);
}

export function replacementReasons(t: T) {
  // value отправляется обратно в POST /shop/replacements; «Другое» требует comment
  return REPLACEMENT_REASONS.map((value) => ({ value, label: t(value), needsComment: value === "Другое" }));
}

// Что из полученного заказа можно заявить на замену и сколько
export async function replaceableView(ctx: ShopAuth, orderId: string, t: T) {
  const order = await db.order.findUnique({ where: { id: orderId }, include: { items: { include: { productUnit: { include: { product: true } } }, orderBy: { createdAt: "asc" } } } });
  if (!order || order.shopId !== ctx.shop.id || order.status === "DRAFT") throw new ApiError(404, "not_found", "Заказ не найден");
  const received = RECEIVED.includes(order.status);
  const items = [];
  if (received) {
    for (const i of order.items) {
      if (!i.productUnit.product.allowReplacement) continue;
      const left = await replaceableQty(i.id);
      if (left > 0) items.push({ orderItemId: i.id, productName: i.productName, unitLabel: t(i.unitLabel), maxQty: left, fraction: allowsFraction(i.productUnit.kind) });
    }
  }
  return { orderId: order.id, orderNumber: order.number, received, items, reasons: replacementReasons(t) };
}
