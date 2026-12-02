import "server-only";
import { db } from "@/lib/db";
import { generateTempPassword, hashPassword } from "@/lib/auth/password";
import { writeAudit } from "@/lib/audit";
import { releaseCourierWork } from "@/lib/delivery";
import { notifyUsers } from "@/lib/notify";
import { OrderError } from "@/lib/orders";
import { actorRoleTag, canManageMember, canSetDelivers } from "@/lib/supplier-roles";
import type { SupplierRole } from "@/generated/prisma/enums";

// Команда поставщика для мобильного API. Правила те же, что в действиях сайта
// (src/app/supplier/actions.ts): при изменении одного места правьте и другое.

type Actor = { userId: string; role: SupplierRole; supplier: { id: string; displayName: string } };

export class TeamFieldError extends Error {
  constructor(public field: string, message: string) {
    super(message);
  }
}

export async function addSupplierMember(actor: Actor, input: { fullName: string; phone: string; role: "ADMIN" | "COURIER" }) {
  if (!canManageMember(actor.role, input.role)) throw new OrderError("Недостаточно прав для добавления этой роли");
  let user = await db.user.findUnique({ where: { phone: input.phone } });
  let tempPassword: string | null = null;
  if (user?.isSuperAdmin) throw new TeamFieldError("phone", "Этот телефон нельзя добавить");
  if (user) {
    const existing = await db.supplierMember.findUnique({ where: { supplierId_userId: { supplierId: actor.supplier.id, userId: user.id } } });
    if (existing) throw new TeamFieldError("phone", "Этот пользователь уже в команде");
    // Чужого владельца или сотрудника магазина в команду не добавить: согласия он не давал
    if (await db.shopMember.count({ where: { userId: user.id, isActive: true } })) throw new TeamFieldError("phone", "Этот телефон уже зарегистрирован как магазин");
  } else {
    tempPassword = generateTempPassword();
    user = await db.user.create({ data: { phone: input.phone, fullName: input.fullName, passwordHash: await hashPassword(tempPassword), mustChangePassword: true } });
  }
  const member = await db.supplierMember.create({ data: { supplierId: actor.supplier.id, userId: user.id, role: input.role } });
  await writeAudit({ entity: "SupplierMember", entityId: member.id, action: "create", actorRole: actorRoleTag(actor.role), supplierId: actor.supplier.id, changes: [{ field: "role", old: null, new: input.role }, { field: "user", old: null, new: input.phone }] });
  await notifyUsers([user.id], { type: "supplier.member", title: `Вас добавили в команду «${actor.supplier.displayName}»`, link: input.role === "COURIER" ? "/courier" : "/supplier" });
  return { member, tempPassword };
}

async function ownMember(actor: Actor, memberId: string) {
  const member = await db.supplierMember.findUnique({ where: { id: memberId }, include: { user: true } });
  if (!member || member.supplierId !== actor.supplier.id) return null;
  return member;
}

// Включить или отключить сотрудника. Отключённый сразу теряет доступ, его доставки освобождаются.
export async function setSupplierMemberActive(actor: Actor, memberId: string, isActive: boolean) {
  const member = await ownMember(actor, memberId);
  if (!member) return null;
  if (member.userId === actor.userId || !canManageMember(actor.role, member.role)) throw new OrderError("Недостаточно прав");
  if (member.isActive === isActive) return member;
  await db.supplierMember.update({ where: { id: member.id }, data: { isActive } });
  if (!isActive) {
    await db.session.updateMany({ where: { userId: member.userId, activeSupplierId: actor.supplier.id }, data: { activeSupplierId: null } });
    if (member.role === "COURIER" || member.delivers) await releaseCourierWork(actor.supplier.id, member.userId, actorRoleTag(actor.role));
  }
  await writeAudit({ entity: "SupplierMember", entityId: member.id, action: isActive ? "activate" : "deactivate", actorRole: actorRoleTag(actor.role), supplierId: actor.supplier.id, changes: [{ field: "isActive", old: member.isActive, new: isActive }] });
  return member;
}

// «Сам развожу заказы» для владельца или администратора
export async function setSupplierMemberDelivers(actor: Actor, memberId: string, delivers: boolean) {
  const member = await ownMember(actor, memberId);
  if (!member) return null;
  if (!canSetDelivers(actor.role, member.role, member.userId === actor.userId)) throw new OrderError("Недостаточно прав");
  if (member.delivers === delivers) return member;
  if (!delivers) {
    const [orders, replacements] = await Promise.all([
      db.order.count({ where: { supplierId: actor.supplier.id, courierId: member.userId, status: { in: ["ASSIGNED", "IN_TRANSIT", "DELIVERY_PROBLEM", "NEEDS_CONFIRMATION"] } } }),
      db.replacement.count({ where: { supplierId: actor.supplier.id, courierId: member.userId, status: "ASSIGNED" } }),
    ]);
    if (orders + replacements > 0) throw new OrderError(`Сначала завершите или передайте другому доставщику: заказов ${orders}, замен ${replacements}`);
  }
  await db.supplierMember.update({ where: { id: member.id }, data: { delivers } });
  await writeAudit({ entity: "SupplierMember", entityId: member.id, action: "delivers.update", actorRole: actorRoleTag(actor.role), supplierId: actor.supplier.id, changes: [{ field: "delivers", old: member.delivers, new: delivers }] });
  return member;
}

// Новый временный пароль сотруднику, который работает только у этого поставщика
export async function resetSupplierMemberPassword(actor: Actor, memberId: string) {
  const member = await ownMember(actor, memberId);
  if (!member) return null;
  if (member.userId === actor.userId || !canManageMember(actor.role, member.role)) throw new OrderError("Недостаточно прав");
  const elsewhere = await db.supplierMember.count({ where: { userId: member.userId, NOT: { supplierId: actor.supplier.id } } });
  const shops = await db.shopMember.count({ where: { userId: member.userId } });
  if (elsewhere > 0 || shops > 0 || member.user.isSuperAdmin) throw new OrderError("Пользователь работает и в других организациях, пароль он меняет сам");
  const tempPassword = generateTempPassword();
  await db.user.update({ where: { id: member.userId }, data: { passwordHash: await hashPassword(tempPassword), mustChangePassword: true } });
  await db.session.deleteMany({ where: { userId: member.userId } });
  await writeAudit({ entity: "User", entityId: member.userId, action: "password.reset", actorRole: actorRoleTag(actor.role), supplierId: actor.supplier.id });
  return { tempPassword, name: member.user.fullName };
}
