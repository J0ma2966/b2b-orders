import "server-only";
import type { Supplier } from "@/generated/prisma/client";
import type { SupplierRole } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { OrderError, notifyShop } from "@/lib/orders";
import { actorRoleTag } from "@/lib/supplier-roles";
import { loadTerritoryMap } from "@/lib/territory";
import { formatMoney } from "@/lib/format";
import { territoryLabel, type TerritoryNode } from "./territory-core";
import { matchTerritory } from "./delivery-schedule-core";

// Минимальная сумма заказа по районам (страница «Районы и дни доставки», вкладка «Минимум»,
// и /api/v1/supplier/min-order). Поставщик создаёт лимиты с названием и суммой и отмечает
// в каждом свои районы. Район — не больше чем в одном лимите: отмеченный в новом лимите,
// он уходит из прежнего. Район без лимита — без минимума.

type Actor = { role: SupplierRole; supplier: Supplier };
type Translate = (s: string) => string;

export type MinOrderInput = { name: string; amount: number; territoryIds: string[] };

export async function minOrderView(supplierId: string, t: Translate = (s) => s) {
  const [limits, rows, byId] = await Promise.all([
    db.minOrderLimit.findMany({ where: { supplierId }, orderBy: [{ amount: "asc" }, { createdAt: "asc" }] }),
    db.supplierTerritory.findMany({ where: { supplierId }, select: { territoryId: true, minOrderLimitId: true } }),
    loadTerritoryMap(),
  ]);
  const territories = rows
    .map((r) => ({
      territoryId: r.territoryId,
      name: t(byId.get(r.territoryId)?.name ?? ""),
      label: territoryLabel(r.territoryId, byId, t),
      limitId: r.minOrderLimitId,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return {
    limits: limits.map((l) => ({
      id: l.id,
      name: l.name,
      amount: Number(l.amount),
      territoryIds: territories.filter((x) => x.limitId === l.id).map((x) => x.territoryId),
    })),
    territories,
    // Районы, где минимума нет
    freeCount: territories.filter((x) => x.limitId === null).length,
  };
}

export type MinOrderView = Awaited<ReturnType<typeof minOrderView>>;

function clean(input: MinOrderInput) {
  const name = input.name.trim().slice(0, 60);
  if (!name) throw new OrderError("Введите название лимита");
  const amount = Math.round(input.amount * 100) / 100;
  if (!(Number.isFinite(amount) && amount > 0 && amount <= 1e12)) throw new OrderError("Укажите сумму больше нуля");
  return { name, amount, territoryIds: [...new Set(input.territoryIds.filter(Boolean))] };
}

async function assertOwnTerritories(supplierId: string, ids: string[]) {
  if (ids.length === 0) return;
  const own = await db.supplierTerritory.count({ where: { supplierId, territoryId: { in: ids } } });
  if (own !== ids.length) throw new OrderError("Территория не входит в вашу территорию доставки");
}

// Сумма для каждого района до изменения — чтобы предупредить магазины, у которых минимум поменялся
async function snapshot(supplierId: string) {
  const rows = await db.supplierTerritory.findMany({ where: { supplierId }, select: { territoryId: true, minOrderLimit: { select: { amount: true } } } });
  return new Map(rows.map((r) => [r.territoryId, r.minOrderLimit ? Number(r.minOrderLimit.amount) : null]));
}

export async function createMinOrderLimit(actor: Actor, input: MinOrderInput) {
  const supplierId = actor.supplier.id;
  const d = clean(input);
  await assertOwnTerritories(supplierId, d.territoryIds);
  const before = await snapshot(supplierId);
  const limit = await db.$transaction(async (tx) => {
    const l = await tx.minOrderLimit.create({ data: { supplierId, name: d.name, amount: d.amount } });
    if (d.territoryIds.length)
      await tx.supplierTerritory.updateMany({ where: { supplierId, territoryId: { in: d.territoryIds } }, data: { minOrderLimitId: l.id } });
    await writeAudit(
      { entity: "MinOrderLimit", entityId: l.id, action: "minorder.create", actorRole: actorRoleTag(actor.role), supplierId, changes: [{ field: "limit", old: null, new: d }] },
      tx,
    );
    return l;
  });
  await notifyShopsAboutMin(actor.supplier, before);
  return limit.id;
}

// Изменение лимита. territoryIds (если передан) — итоговый список районов лимита:
// снятые районы остаются без минимума, добавленные уходят из своих прежних лимитов.
export async function updateMinOrderLimit(actor: Actor, id: string, input: Partial<MinOrderInput>) {
  const supplierId = actor.supplier.id;
  const cur = await db.minOrderLimit.findFirst({ where: { id, supplierId }, include: { territories: { select: { territoryId: true } } } });
  if (!cur) throw new OrderError("Лимит не найден");
  const oldIds = cur.territories.map((x) => x.territoryId).sort();
  const d = clean({ name: input.name ?? cur.name, amount: input.amount ?? Number(cur.amount), territoryIds: input.territoryIds ?? oldIds });
  await assertOwnTerritories(supplierId, d.territoryIds);
  const newIds = [...d.territoryIds].sort();
  const changes = [
    ...(d.name !== cur.name ? [{ field: "name", old: cur.name, new: d.name }] : []),
    ...(d.amount !== Number(cur.amount) ? [{ field: "amount", old: Number(cur.amount), new: d.amount }] : []),
    ...(JSON.stringify(oldIds) !== JSON.stringify(newIds) ? [{ field: "territories", old: oldIds, new: newIds }] : []),
  ];
  if (changes.length === 0) return 0;
  const before = await snapshot(supplierId);
  await db.$transaction(async (tx) => {
    await tx.minOrderLimit.update({ where: { id }, data: { name: d.name, amount: d.amount } });
    await tx.supplierTerritory.updateMany({ where: { supplierId, minOrderLimitId: id, territoryId: { notIn: newIds } }, data: { minOrderLimitId: null } });
    if (newIds.length) await tx.supplierTerritory.updateMany({ where: { supplierId, territoryId: { in: newIds } }, data: { minOrderLimitId: id } });
    await writeAudit({ entity: "MinOrderLimit", entityId: id, action: "minorder.update", actorRole: actorRoleTag(actor.role), supplierId, changes }, tx);
  });
  await notifyShopsAboutMin(actor.supplier, before);
  return changes.length;
}

// Удаление: районы лимита остаются без минимума
export async function deleteMinOrderLimit(actor: Actor, id: string) {
  const supplierId = actor.supplier.id;
  const cur = await db.minOrderLimit.findFirst({ where: { id, supplierId } });
  if (!cur) throw new OrderError("Лимит не найден");
  const before = await snapshot(supplierId);
  await db.$transaction(async (tx) => {
    await tx.minOrderLimit.delete({ where: { id } });
    await writeAudit(
      { entity: "MinOrderLimit", entityId: id, action: "minorder.delete", actorRole: actorRoleTag(actor.role), supplierId, changes: [{ field: "limit", old: { name: cur.name, amount: Number(cur.amount) }, new: null }] },
      tx,
    );
  });
  await notifyShopsAboutMin(actor.supplier, before);
}

// Магазинам, которые уже работают с поставщиком, — если минимум для их района поменялся
async function notifyShopsAboutMin(supplier: Supplier, before: Map<string, number | null>) {
  const after = await snapshot(supplier.id);
  const changed = [...after].some(([id, v]) => before.get(id) !== v);
  if (!changed) return;
  const byId = (await loadTerritoryMap()) as Map<string, TerritoryNode>;
  const accounts = await db.shopAccount.findMany({ where: { supplierId: supplier.id, shop: { isBlocked: false } }, select: { shop: { select: { id: true, territoryId: true } } } });
  for (const { shop } of accounts) {
    const was = matchTerritory(shop.territoryId, before, byId);
    const now = matchTerritory(shop.territoryId, after, byId);
    if (!now || (was && was.value === now.value)) continue;
    await notifyShop(shop.id, {
      type: "minorder.changed",
      title: `Поставщик ${supplier.displayName} изменил минимальную сумму заказа`,
      body: now.value === null ? "Теперь без минимума" : `Теперь: ${formatMoney(now.value)}`,
      link: `/shop/suppliers/${supplier.id}`,
      entity: "Supplier",
      entityId: supplier.id,
    });
  }
}
