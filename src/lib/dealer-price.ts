import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { ancestorChain } from "@/lib/territory-core";
import { dealerPrice } from "@/lib/dealer-core";

// Цена дилера для магазина (этап 6): если поставщик продаёт через дилеров («Как вы продаёте?» — дилеры),
// а район магазина закреплён за дилером, магазин видит и заказывает по цене дилера:
// цена завода + наценка этого дилера. Ближайший район (самый мелкий) важнее области.
// Возвращает наценку в % по каждому поставщику; нет записи — цена завода.
// client — транзакция, если вызов внутри неё (иначе второе соединение из пула при оформлении многих заказов сразу)
type Client = Pick<typeof db, "supplier" | "territory" | "deliveryAssignment" | "dealer" | "shop">;

export async function dealerMarkups(shopTerritoryId: string | null | undefined, supplierIds?: string[], client: Client = db): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!shopTerritoryId) return out;
  // Обычный поставщик (не через дилеров) — сразу цена завода, без лишних запросов
  const dealersMode = await client.supplier.count({ where: { salesMode: "DEALERS", ...(supplierIds && { id: { in: supplierIds } }) } });
  if (dealersMode === 0) return out;
  const territories = await client.territory.findMany({ select: { id: true, parentId: true, name: true, type: true } });
  const chain = ancestorChain(shopTerritoryId, new Map(territories.map((t) => [t.id, t]))).map((t) => t.id);
  const assignments = await client.deliveryAssignment.findMany({
    where: {
      territoryId: { in: chain },
      ...(supplierIds && { supplierId: { in: supplierIds } }),
      territory: { supplier: { salesMode: "DEALERS" } },
    },
    select: { supplierId: true, territoryId: true, courierId: true },
    orderBy: { createdAt: "asc" },
  });
  if (assignments.length === 0) return out;
  const dealers = await client.dealer.findMany({
    where: { OR: assignments.map((a) => ({ supplierId: a.supplierId, userId: a.courierId })) },
    select: { supplierId: true, userId: true, markupPercent: true },
  });
  const markup = new Map(dealers.map((d) => [`${d.supplierId}:${d.userId}`, Number(d.markupPercent)]));
  // chain идёт от района магазина вверх: чем раньше в цепочке, тем точнее
  const rank = new Map(chain.map((id, i) => [id, i]));
  const best = new Map<string, number>();
  for (const a of assignments) {
    const m = markup.get(`${a.supplierId}:${a.courierId}`);
    if (m === undefined) continue;
    const r = rank.get(a.territoryId) ?? 99;
    if (r < (best.get(a.supplierId) ?? Infinity)) {
      best.set(a.supplierId, r);
      out.set(a.supplierId, m);
    }
  }
  return out;
}

export async function shopDealerMarkups(shopId: string, supplierIds?: string[], client: Client = db) {
  const shop = await client.shop.findUnique({ where: { id: shopId }, select: { territoryId: true } });
  return dealerMarkups(shop?.territoryId, supplierIds, client);
}

// Подменяет цены единиц в загруженных товарах на цену дилера (витрина, карточка товара)
export function applyDealerPrices<T extends { supplierId: string; units: { price: Prisma.Decimal | null }[] }>(products: T[], markups: Map<string, number>): T[] {
  if (markups.size === 0) return products;
  for (const p of products) {
    const m = markups.get(p.supplierId);
    if (!m) continue;
    for (const u of p.units) if (u.price !== null) u.price = new Prisma.Decimal(dealerPrice(Number(u.price), m));
  }
  return products;
}

// Цена единицы для магазина в заказе (корзина, оформление, «добавил при доставке»)
export function shopUnitPrice(price: Prisma.Decimal, markup: number | undefined) {
  return markup ? new Prisma.Decimal(dealerPrice(Number(price), markup)) : price;
}
