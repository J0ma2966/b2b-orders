import "server-only";
import type { Shop } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { diffFields, writeAudit } from "@/lib/audit";
import { OrderError } from "@/lib/orders";

// Данные магазина (владелец меняет их в «Настройках» на сайте и в приложении). Общий код,
// чтобы сайт и мобильное API сохраняли профиль одинаково и одинаково писали журнал.

export type ShopProfileInput = {
  name: string;
  inn: string | null;
  phone: string;
  phone2: string | null;
  contactName: string;
  address: string;
  territoryId: string;
  lat: number;
  lng: number;
};

// Территория магазина — регион, город или район (не страна целиком)
export async function assertShopTerritory(territoryId: string) {
  const t = await db.territory.findUnique({ where: { id: territoryId }, select: { type: true, isActive: true } });
  if (!t || t.type === "COUNTRY" || !t.isActive) throw new OrderError("Выберите регион и город");
}

// newPhotoPath — новое фото витрины (хранятся последние 5). Возвращает, было ли что менять.
export async function saveShopProfile(shop: Shop, input: ShopProfileInput, newPhotoPath?: string) {
  if (input.territoryId !== shop.territoryId) await assertShopTerritory(input.territoryId);
  const data = { ...input, photoPaths: newPhotoPath ? [...shop.photoPaths, newPhotoPath].slice(-5) : shop.photoPaths };
  const changes = diffFields(shop, data, ["name", "inn", "phone", "phone2", "contactName", "address", "territoryId", "lat", "lng", "photoPaths"]);
  if (changes.length === 0) return { changed: false, shop };
  const updated = await db.shop.update({ where: { id: shop.id }, data });
  await writeAudit({ entity: "Shop", entityId: shop.id, action: "profile.update", actorRole: "SHOP", shopId: shop.id, changes });
  return { changed: true, shop: updated };
}
