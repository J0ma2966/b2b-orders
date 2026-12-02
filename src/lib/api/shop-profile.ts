import "server-only";
import type { Shop } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { T } from "@/lib/i18n/core";
import { fileUrl } from "@/lib/storage-url";
import { loadTerritoryMap } from "@/lib/territory";
import { territoryLabel } from "@/lib/territory-core";
import type { ShopAuth } from "./auth";

// Профиль и сотрудники магазина для мобильного API

export async function shopProfileDto(shop: Shop, ctx: Pick<ShopAuth, "isOwner">, t: T) {
  const byId = await loadTerritoryMap();
  return {
    id: shop.id,
    name: shop.name,
    inn: shop.inn,
    phone: shop.phone,
    phone2: shop.phone2,
    contactName: shop.contactName,
    address: shop.address,
    lat: shop.lat,
    lng: shop.lng,
    territoryId: shop.territoryId,
    territoryLabel: territoryLabel(shop.territoryId, byId, t),
    photos: shop.photoPaths.map((p) => fileUrl(p)!),
    // NEW — новый, VERIFIED — проверен, FAILED_CHECK — не прошёл проверку
    status: shop.status,
    isBlocked: shop.isBlocked,
    // Менять профиль и сотрудников может только владелец
    canEdit: ctx.isOwner,
    createdAt: shop.createdAt.toISOString(),
    updatedAt: shop.updatedAt.toISOString(),
  };
}

export async function teamView(shopId: string) {
  const members = await db.shopMember.findMany({ where: { shopId }, include: { user: true }, orderBy: [{ role: "asc" }, { createdAt: "asc" }] });
  return {
    members: members.map((m) => ({
      id: m.id,
      userId: m.userId,
      fullName: m.user.fullName,
      phone: m.user.phone,
      role: m.role,
      isActive: m.isActive,
      // Сотрудник ещё не сменил временный пароль (не входил)
      mustChangePassword: m.user.mustChangePassword,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

// Справочник территорий для выбора региона/города/района (дерево по parentId)
export async function territoriesView(t: T) {
  const rows = await db.territory.findMany({
    where: { isActive: true },
    select: { id: true, name: true, type: true, parentId: true, sortOrder: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  return rows.map((r) => ({ id: r.id, parentId: r.parentId, name: t(r.name), type: r.type, selectable: r.type !== "COUNTRY" }));
}
