import "server-only";
import type { Supplier } from "@/generated/prisma/client";
import type { SupplierRole } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { getAuth } from "@/lib/auth/current";
import { OrderError, notifyShop } from "@/lib/orders";
import { notifyUsers } from "@/lib/notify";
import { actorRoleTag, delivererWhere } from "@/lib/supplier-roles";
import { loadTerritoryMap } from "@/lib/territory";
import { territoryLabel, type TerritoryNode } from "./territory-core";
import { WEEKDAY_SHORT } from "./order-core";
import { daysForText, deriveTerritory, findConflicts, matchTerritory, normDays, type Assignment } from "./delivery-schedule-core";

// Расписание доставки поставщика (страница «Территория», шаги 2–3, и /api/v1/supplier/territory):
// шаг 2 делит районы между доставщиками, шаг 3 — дни выезда каждого доставщика в его районы.
// Итог по району (дни и основной доставщик) пишется в SupplierTerritory — его читают магазин и заказы.

// userId — кто меняет (себе уведомление не приходит); без него берётся из сессии сайта
type Actor = { role: SupplierRole; supplier: Supplier; userId?: string };
type Translate = (s: string) => string;

export async function scheduleView(supplierId: string, t: Translate = (s) => s) {
  const [rows, assignments, members, byId, supplier] = await Promise.all([
    db.supplierTerritory.findMany({ where: { supplierId } }),
    db.deliveryAssignment.findMany({ where: { supplierId }, orderBy: { createdAt: "asc" } }),
    db.supplierMember.findMany({ where: { supplierId, ...delivererWhere }, include: { user: { select: { fullName: true, phone: true } } }, orderBy: { createdAt: "asc" } }),
    loadTerritoryMap(),
    db.supplier.findUniqueOrThrow({ where: { id: supplierId }, select: { orderCutoffHour: true } }),
  ]);
  const deliverers = members
    .map((m) => ({ id: m.userId, name: m.user.fullName, phone: m.user.phone, role: m.role }))
    // Владелец, который развозит сам, — первым
    .sort((a, b) => Number(b.role === "OWNER") - Number(a.role === "OWNER"));
  const active = new Set(deliverers.map((d) => d.id));
  const territories = rows
    .map((r) => ({
      territoryId: r.territoryId,
      name: t(byId.get(r.territoryId)?.name ?? ""),
      label: territoryLabel(r.territoryId, byId, t),
      // Итог по району: 1 — пн … 7 — вс, пусто — каждый день
      weekdays: r.deliveryWeekdays,
      courierId: r.courierId,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return {
    cutoffHour: supplier.orderCutoffHour,
    territories,
    deliverers,
    // Доставщики, которых убрали из команды, в расписании не показываются
    assignments: assignments.filter((a) => active.has(a.courierId)).map((a) => ({ territoryId: a.territoryId, courierId: a.courierId, weekdays: a.weekdays })),
  };
}

export type ScheduleView = Awaited<ReturnType<typeof scheduleView>>;

// Шаг 2: какие доставщики ездят в каждый район. Новый доставщик района — пока без дней,
// снятый с района теряет его дни. Передаются только меняемые районы.
export async function saveCourierSplit(actor: Actor, split: { territoryId: string; courierIds: string[] }[]) {
  const supplierId = actor.supplier.id;
  const ctx = await loadForSave(supplierId);
  const next: Assignment[] = ctx.assignments.filter((a) => !split.some((s) => s.territoryId === a.territoryId));
  for (const s of split) {
    if (!ctx.territoryIds.has(s.territoryId)) throw new OrderError("Территория не входит в вашу территорию доставки");
    for (const courierId of new Set(s.courierIds)) {
      if (!ctx.deliverers.has(courierId)) throw new OrderError("Доставщик не найден в команде");
      const old = ctx.assignments.find((a) => a.territoryId === s.territoryId && a.courierId === courierId);
      next.push(old ?? { territoryId: s.territoryId, courierId, weekdays: [] });
    }
  }
  return applySchedule(actor, ctx, next, new Map(), "territory.split");
}

export type ScheduleRow = { territoryId: string; courierId: string | null; weekdays: number[] };

// Шаг 3: дни. Строка с courierId — дни доставщика в районе (доставщик закрепляется, если ещё не был);
// courierId null — дни района без доставщиков (например, если в команде никто не развозит).
// Переданные районы заменяются целиком: доставщики района, которых нет в строках, с него снимаются.
export async function saveSchedule(actor: Actor, rows: ScheduleRow[], action = "territory.schedule") {
  const supplierId = actor.supplier.id;
  const ctx = await loadForSave(supplierId);
  const touched = new Set(rows.map((r) => r.territoryId));
  const next: Assignment[] = ctx.assignments.filter((a) => !touched.has(a.territoryId));
  const plainDays = new Map<string, number[]>();
  for (const r of rows) {
    if (!ctx.territoryIds.has(r.territoryId)) throw new OrderError("Территория не входит в вашу территорию доставки");
    const weekdays = normDays(r.weekdays);
    if (r.courierId === null) {
      plainDays.set(r.territoryId, weekdays.length === 7 ? [] : weekdays);
      continue;
    }
    if (!ctx.deliverers.has(r.courierId)) throw new OrderError("Доставщик не найден в команде");
    const old = ctx.assignments.find((a) => a.territoryId === r.territoryId && a.courierId === r.courierId);
    next.push({ territoryId: r.territoryId, courierId: r.courierId, weekdays, createdAt: old?.createdAt });
  }
  assertNoConflict(ctx, next);
  return applySchedule(actor, ctx, next, plainDays, action);
}

// Страница доставщика («Сотрудники и доставщики» → «Районы и дни»): его районы и дни целиком.
// Район без дней — закреплён, дни не отмечены. Остальные доставщики не меняются.
export async function saveCourierSchedule(actor: Actor, courierId: string, places: { territoryId: string; weekdays: number[] }[]) {
  const ctx = await loadForSave(actor.supplier.id);
  if (!ctx.deliverers.has(courierId)) throw new OrderError("Доставщик не найден в команде");
  const next: Assignment[] = ctx.assignments.filter((a) => a.courierId !== courierId);
  for (const p of places) {
    if (!ctx.territoryIds.has(p.territoryId)) throw new OrderError("Территория не входит в вашу территорию доставки");
    const old = ctx.assignments.find((a) => a.territoryId === p.territoryId && a.courierId === courierId);
    next.push({ territoryId: p.territoryId, courierId, weekdays: normDays(p.weekdays), createdAt: old?.createdAt });
  }
  assertNoConflict(ctx, next);
  return applySchedule(actor, ctx, next, new Map(), "territory.courier");
}

async function loadForSave(supplierId: string) {
  const [rows, assignments, members, byId] = await Promise.all([
    db.supplierTerritory.findMany({ where: { supplierId } }),
    db.deliveryAssignment.findMany({ where: { supplierId }, orderBy: { createdAt: "asc" } }),
    db.supplierMember.findMany({ where: { supplierId, ...delivererWhere }, include: { user: { select: { fullName: true } } } }),
    loadTerritoryMap(),
  ]);
  const deliverers = new Map(members.map((m) => [m.userId, m.user.fullName]));
  return {
    supplierId,
    rows,
    // Строки ушедших из команды не учитываются и при сохранении удаляются
    assignments: assignments.filter((a) => deliverers.has(a.courierId)) as Assignment[],
    allAssignments: assignments as Assignment[],
    territoryIds: new Set(rows.map((r) => r.territoryId)),
    deliverers,
    byId,
  };
}

type SaveCtx = Awaited<ReturnType<typeof loadForSave>>;

function assertNoConflict(ctx: SaveCtx, next: Assignment[]) {
  const conflict = findConflicts(next)[0];
  if (!conflict) return;
  const place = ctx.byId.get(conflict.territoryId)?.name ?? "";
  const [a, b] = conflict.courierIds.map((id) => ctx.deliverers.get(id) ?? "");
  throw new OrderError(`${place}: ${WEEKDAY_SHORT[conflict.weekday - 1]} отмечен и у ${a}, и у ${b}. Один день района — у одного доставщика`);
}

const key = (a: Assignment) => `${a.territoryId}|${a.courierId}`;
const sameDays = (a: number[], b: number[]) => JSON.stringify(normDays(a)) === JSON.stringify(normDays(b));

// Записывает строки расписания, пересчитывает итог по районам, пишет журнал и рассылает уведомления
async function applySchedule(actor: Actor, ctx: SaveCtx, next: Assignment[], plainDays: Map<string, number[]>, action: string) {
  const { supplierId } = ctx;
  const before = new Map(ctx.allAssignments.map((a) => [key(a), a]));
  const after = new Map(next.map((a) => [key(a), { ...a, weekdays: normDays(a.weekdays) }]));
  const removed = [...before.values()].filter((a) => !after.has(key(a)));
  const upserts = [...after.values()].filter((a) => !before.has(key(a)) || !sameDays(before.get(key(a))!.weekdays, a.weekdays));

  // Итог по районам
  const byTerritory = new Map<string, Assignment[]>();
  for (const a of after.values()) byTerritory.set(a.territoryId, [...(byTerritory.get(a.territoryId) ?? []), a]);
  const territoryUpdates: { territoryId: string; weekdays: number[]; courierId: string | null }[] = [];
  for (const r of ctx.rows) {
    const list = byTerritory.get(r.territoryId) ?? [];
    const derived = list.length > 0 ? deriveTerritory(list) : { weekdays: plainDays.get(r.territoryId) ?? r.deliveryWeekdays, courierId: null };
    if (!sameDays(derived.weekdays, r.deliveryWeekdays) || derived.courierId !== r.courierId) territoryUpdates.push({ territoryId: r.territoryId, ...derived });
  }
  if (removed.length === 0 && upserts.length === 0 && territoryUpdates.length === 0) return 0;

  const changes = [
    ...removed.map((a) => ({ field: `schedule.${a.territoryId}.${a.courierId}`, old: a.weekdays, new: null })),
    ...upserts.map((a) => ({ field: `schedule.${a.territoryId}.${a.courierId}`, old: before.get(key(a))?.weekdays ?? null, new: a.weekdays })),
    ...territoryUpdates.map((u) => {
      const r = ctx.rows.find((x) => x.territoryId === u.territoryId)!;
      return { field: `territory.${u.territoryId}`, old: { weekdays: r.deliveryWeekdays, courierId: r.courierId }, new: { weekdays: u.weekdays, courierId: u.courierId } };
    }),
  ];
  await db.$transaction(async (tx) => {
    for (const a of removed) await tx.deliveryAssignment.delete({ where: { supplierId_territoryId_courierId: { supplierId, territoryId: a.territoryId, courierId: a.courierId } } });
    for (const a of upserts)
      await tx.deliveryAssignment.upsert({
        where: { supplierId_territoryId_courierId: { supplierId, territoryId: a.territoryId, courierId: a.courierId } },
        create: { supplierId, territoryId: a.territoryId, courierId: a.courierId, weekdays: a.weekdays },
        update: { weekdays: a.weekdays },
      });
    for (const u of territoryUpdates)
      await tx.supplierTerritory.update({ where: { supplierId_territoryId: { supplierId, territoryId: u.territoryId } }, data: { deliveryWeekdays: u.weekdays, courierId: u.courierId } });
    await writeAudit({ entity: "Supplier", entityId: supplierId, action, actorRole: actorRoleTag(actor.role), supplierId, changes }, tx);
  });

  // Доставщикам — если поменялись их районы или дни (себе поставщик уведомление не шлёт)
  const actorUser = actor.userId ?? (await getAuth())?.user.id ?? null;
  const couriers = new Set([...removed, ...upserts].map((a) => a.courierId));
  couriers.delete(actorUser ?? "");
  await notifyUsers([...couriers].filter((id) => ctx.deliverers.has(id)), {
    type: "schedule.changed",
    title: "Ваше расписание доставки изменилось",
    body: actor.supplier.displayName,
    link: "/courier/schedule",
    entity: "Supplier",
    entityId: supplierId,
  });

  // Магазинам, которые уже работают с поставщиком, — если поменялись дни доставки в их район
  if (territoryUpdates.length > 0) await notifyShopsAboutDays(actor.supplier, ctx, territoryUpdates);
  return changes.length;
}

async function notifyShopsAboutDays(supplier: Supplier, ctx: SaveCtx, updates: { territoryId: string; weekdays: number[] }[]) {
  const oldDays = new Map(ctx.rows.map((r) => [r.territoryId, r.deliveryWeekdays]));
  const newDays = new Map(oldDays);
  for (const u of updates) newDays.set(u.territoryId, u.weekdays);
  const accounts = await db.shopAccount.findMany({ where: { supplierId: supplier.id, shop: { isBlocked: false } }, select: { shop: { select: { id: true, territoryId: true } } } });
  for (const { shop } of accounts) {
    const was = matchTerritory(shop.territoryId, oldDays, ctx.byId as Map<string, TerritoryNode>);
    const now = matchTerritory(shop.territoryId, newDays, ctx.byId as Map<string, TerritoryNode>);
    if (!was || !now || sameDays(was.value, now.value)) continue;
    await notifyShop(shop.id, {
      type: "schedule.changed",
      title: `Поставщик ${supplier.displayName} изменил дни доставки`,
      body: `Теперь: ${daysForText(now.value, WEEKDAY_SHORT)}`,
      link: "/shop/delivery-days",
      entity: "Supplier",
      entityId: supplier.id,
    });
  }
}

// Расписание доставщика у поставщика: по дням недели — районы, куда он выезжает
export async function courierWeek(supplierId: string, courierId: string, t: Translate = (s) => s) {
  const [assignments, byId] = await Promise.all([
    db.deliveryAssignment.findMany({ where: { supplierId, courierId }, orderBy: { createdAt: "asc" } }),
    loadTerritoryMap(),
  ]);
  const places = assignments.map((a) => ({ territoryId: a.territoryId, name: t(byId.get(a.territoryId)?.name ?? ""), label: territoryLabel(a.territoryId, byId, t), weekdays: a.weekdays }));
  return {
    // Районы без отмеченных дней: закреплены, но день ещё не назначен
    unscheduled: places.filter((p) => p.weekdays.length === 0),
    days: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, places: places.filter((p) => p.weekdays.includes(weekday)) })),
  };
}
