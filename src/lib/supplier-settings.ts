import "server-only";
import type { Supplier } from "@/generated/prisma/client";
import type { SalesMode, SupplierRole } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { diffFields, writeAudit } from "@/lib/audit";
import { OrderError } from "@/lib/orders";
import { actorRoleTag, delivererWhere } from "@/lib/supplier-roles";
import { notifySuperAdmins } from "@/lib/notify";
import { supplierTransition } from "@/lib/statuses";
import { saveSchedule } from "@/lib/delivery-schedule";

// Настройки компании поставщика: профиль, условия заказа, территория доставки, дни доставки.
// Общие для сайта (src/app/supplier/actions.ts) и мобильного API (/api/v1/supplier/...).
// Каждая функция возвращает число изменений (0 — «Изменений нет») и пишет журнал действий.

type Actor = { role: SupplierRole; supplier: Supplier };

export type OrderTerms = {
  orderCutoffHour: number | null;
  creditOverLimitBlock: boolean;
  skipAssembly: boolean;
};

export async function saveOrderTerms(actor: Actor, data: OrderTerms) {
  const s = actor.supplier;
  const changes = diffFields(s, data, ["orderCutoffHour", "creditOverLimitBlock", "skipAssembly"]);
  if (changes.length === 0) return 0;
  await db.supplier.update({ where: { id: s.id }, data });
  await writeAudit({ entity: "Supplier", entityId: s.id, action: "terms.update", actorRole: actorRoleTag(actor.role), supplierId: s.id, changes });
  return changes.length;
}

// «Как вы продаёте?»: меняет набор разделов в меню, данные не трогает
export async function saveSalesMode(actor: Actor, salesMode: SalesMode) {
  const s = actor.supplier;
  if (s.salesMode === salesMode) return 0;
  await db.supplier.update({ where: { id: s.id }, data: { salesMode } });
  await writeAudit({ entity: "Supplier", entityId: s.id, action: "salesMode.update", actorRole: actorRoleTag(actor.role), supplierId: s.id, changes: [{ field: "salesMode", old: s.salesMode, new: salesMode }] });
  return 1;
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
  // ИНН (STIR) можно указать здесь только один раз, если при регистрации его не было.
  // Заполненный ИНН меняет только администратор платформы.
  inn?: string;
};

export const INN_TAKEN = "Поставщик с таким ИНН уже зарегистрирован";

const PROFILE_FIELDS = [
  "displayName", "legalName", "legalAddress", "phone", "extraPhones", "email", "website", "contactPerson",
  "description", "officeTerritoryId", "officeAddress", "officeLat", "officeLng", "logoPath",
] as const;

export async function saveSupplierProfile(actor: Actor, data: SupplierProfile) {
  const s = actor.supplier;
  if (!(await db.territory.count({ where: { id: data.officeTerritoryId } }))) throw new OrderError("Неверная территория");
  const { inn, ...rest } = data;
  const setInn = !!inn && !s.inn;
  if (setInn && (await db.supplier.findUnique({ where: { inn }, select: { id: true } }))) throw new OrderError(INN_TAKEN);
  const patch = setInn ? { ...rest, inn } : rest;
  const changes = diffFields(s, patch, setInn ? [...PROFILE_FIELDS, "inn"] : [...PROFILE_FIELDS]);
  if (changes.length === 0) return 0;
  await db.supplier.update({ where: { id: s.id }, data: patch });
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

// П5, П8 (старый вид, PUT /api/v1/supplier/territory/terms): дни доставки (1 — пн … 7 — вс,
// пусто — каждый день) и один доставщик на район. Теперь это частный случай расписания:
// район получает одного доставщика с этими днями (или дни без доставщика). Доставщик не из команды — «не закреплён».
export async function saveTerritoryTerms(actor: Actor, input: TerritoryTerms[]) {
  const couriers = await db.supplierMember.findMany({ where: { supplierId: actor.supplier.id, ...delivererWhere }, select: { userId: true } });
  const courierIds = new Set(couriers.map((c) => c.userId));
  return saveSchedule(
    actor,
    input.map((t) => ({ territoryId: t.territoryId, courierId: t.courierId && courierIds.has(t.courierId) ? t.courierId : null, weekdays: t.weekdays })),
    "territory.terms",
  );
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
