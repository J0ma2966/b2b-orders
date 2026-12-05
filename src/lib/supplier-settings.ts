import "server-only";
import type { Supplier } from "@/generated/prisma/client";
import type { SupplierRole } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { diffFields, writeAudit } from "@/lib/audit";
import { OrderError } from "@/lib/orders";
import { actorRoleTag, delivererWhere } from "@/lib/supplier-roles";
import { notifySuperAdmins } from "@/lib/notify";
import { supplierTransition } from "@/lib/statuses";

// Настройки компании поставщика: профиль, условия заказа, территория доставки, дни доставки.
// Общие для сайта (src/app/supplier/actions.ts) и мобильного API (/api/v1/supplier/...).
// Каждая функция возвращает число изменений (0 — «Изменений нет») и пишет журнал действий.

type Actor = { role: SupplierRole; supplier: Supplier };

export type OrderTerms = {
  minOrderTotal: number | null;
  orderCutoffHour: number | null;
  creditOverLimitBlock: boolean;
  skipAssembly: boolean;
};

export async function saveOrderTerms(actor: Actor, data: OrderTerms) {
  const s = actor.supplier;
  const before = { ...s, minOrderTotal: s.minOrderTotal === null ? null : Number(s.minOrderTotal) };
  const changes = diffFields(before, data, ["minOrderTotal", "orderCutoffHour", "creditOverLimitBlock", "skipAssembly"]);
  if (changes.length === 0) return 0;
  await db.supplier.update({ where: { id: s.id }, data });
  await writeAudit({ entity: "Supplier", entityId: s.id, action: "terms.update", actorRole: actorRoleTag(actor.role), supplierId: s.id, changes });
  return changes.length;
}

export type SupplierProfile = {
  displayName: string;
  legalName: string;
  legalAddress: string;
  phone: string;
  extraPhones: string[];
  email: string;
  website: string | null;
  contactPerson: string;
  description: string | null;
  officeTerritoryId: string;
  officeAddress: string;
  officeLat: number;
  officeLng: number;
  logoPath: string | null;
};

const PROFILE_FIELDS = [
  "displayName", "legalName", "legalAddress", "phone", "extraPhones", "email", "website", "contactPerson",
  "description", "officeTerritoryId", "officeAddress", "officeLat", "officeLng", "logoPath",
] as const;

export async function saveSupplierProfile(actor: Actor, data: SupplierProfile) {
  const s = actor.supplier;
  if (!(await db.territory.count({ where: { id: data.officeTerritoryId } }))) throw new OrderError("Неверная территория");
  const changes = diffFields(s, data, [...PROFILE_FIELDS]);
  if (changes.length === 0) return 0;
  await db.supplier.update({ where: { id: s.id }, data });
  await writeAudit({ entity: "Supplier", entityId: s.id, action: "profile.update", actorRole: actorRoleTag(actor.role), supplierId: s.id, changes });
  return changes.length;
}

// Территория доставки (ТЗ п. 10): итоговый список. Оставшиеся территории сохраняют дни
// доставки и закреплённого доставщика.
export async function saveTerritories(actor: Actor, territoryIds: string[]) {
  const supplierId = actor.supplier.id;
  const ids = [...new Set(territoryIds.filter(Boolean))];
  if (ids.length === 0) throw new OrderError("Выберите хотя бы одну территорию доставки");
  if ((await db.territory.count({ where: { id: { in: ids } } })) !== ids.length) throw new OrderError("Неверная территория");
  const before = (await db.supplierTerritory.findMany({ where: { supplierId } })).map((t) => t.territoryId).sort();
  const after = [...ids].sort();
  if (JSON.stringify(before) === JSON.stringify(after)) return 0;
  const removed = before.filter((id) => !ids.includes(id));
  const added = ids.filter((id) => !before.includes(id));
  await db.$transaction([
    db.supplierTerritory.deleteMany({ where: { supplierId, territoryId: { in: removed } } }),
    db.supplierTerritory.createMany({ data: added.map((territoryId) => ({ supplierId, territoryId })) }),
  ]);
  await writeAudit({ entity: "Supplier", entityId: supplierId, action: "territory.update", actorRole: actorRoleTag(actor.role), supplierId, changes: [{ field: "territories", old: before, new: after }] });
  return removed.length + added.length;
}

export type TerritoryTerms = { territoryId: string; weekdays: number[]; courierId: string | null };

// П5, П8: дни доставки (1 — пн … 7 — вс, пусто — каждый день) и закреплённый доставщик по
// территориям. Меняются только переданные территории; доставщик не из команды — «не закреплён».
export async function saveTerritoryTerms(actor: Actor, input: TerritoryTerms[]) {
  const supplierId = actor.supplier.id;
  const [rows, couriers] = await Promise.all([
    db.supplierTerritory.findMany({ where: { supplierId } }),
    db.supplierMember.findMany({ where: { supplierId, ...delivererWhere }, select: { userId: true } }),
  ]);
  const byId = new Map(rows.map((r) => [r.territoryId, r]));
  const courierIds = new Set(couriers.map((c) => c.userId));
  const changes = [];
  const updates = [];
  for (const t of input) {
    const r = byId.get(t.territoryId);
    if (!r) throw new OrderError("Территория не входит в вашу территорию доставки");
    const weekdays = [...new Set(t.weekdays)].filter((d) => Number.isInteger(d) && d >= 1 && d <= 7).sort();
    // Все семь дней — то же, что «каждый день»
    const days = weekdays.length === 7 ? [] : weekdays;
    const courierId = t.courierId && courierIds.has(t.courierId) ? t.courierId : null;
    if (JSON.stringify(days) === JSON.stringify(r.deliveryWeekdays) && courierId === r.courierId) continue;
    changes.push({ field: `territory.${r.territoryId}`, old: { weekdays: r.deliveryWeekdays, courierId: r.courierId }, new: { weekdays: days, courierId } });
    updates.push(db.supplierTerritory.update({ where: { supplierId_territoryId: { supplierId, territoryId: r.territoryId } }, data: { deliveryWeekdays: days, courierId } }));
  }
  if (updates.length === 0) return 0;
  await db.$transaction(updates);
  await writeAudit({ entity: "Supplier", entityId: supplierId, action: "territory.terms", actorRole: actorRoleTag(actor.role), supplierId, changes });
  return updates.length;
}

// Повторная отправка заявки на проверку после запроса сведений или отказа. false — сейчас нельзя.
export async function resubmitSupplier(actor: Actor, userId: string | null) {
  const s = actor.supplier;
  const to = supplierTransition("resubmit", s.status);
  if (!to) return false;
  await db.$transaction(async (tx) => {
    await tx.supplier.update({ where: { id: s.id }, data: { status: to } });
    await tx.supplierStatusHistory.create({ data: { supplierId: s.id, fromStatus: s.status, toStatus: to, comment: "Заявка отправлена повторно", userId } });
    await writeAudit(
      { entity: "Supplier", entityId: s.id, action: "moderation.resubmit", actorRole: actorRoleTag(actor.role), supplierId: s.id, changes: [{ field: "status", old: s.status, new: to }] },
      tx,
    );
    await notifySuperAdmins(
      { type: "supplier.application", title: "Поставщик повторно отправил заявку", body: s.legalName, link: `/admin/suppliers/${s.id}`, entity: "Supplier", entityId: s.id },
      tx,
    );
  });
  return true;
}
