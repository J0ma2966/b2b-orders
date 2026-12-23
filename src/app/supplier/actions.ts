"use server";
import { isRepeat, REPEATED } from "@/lib/once";

import { ALL_TILES } from "./tiles";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { parseMarkup } from "@/lib/dealer-core";
import { getAuth, requireSupplier } from "@/lib/auth/current";
import { generateTempPassword, hashPassword } from "@/lib/auth/password";
import { writeAudit } from "@/lib/audit";
import { notifyUsers } from "@/lib/notify";
import { normalizePhone } from "@/lib/phone";
import { normalizeInn } from "@/lib/inn";
import { isRealFile, saveImage, UploadError } from "@/lib/storage";
import { actorRoleTag, canManageMember, canSetDelivers } from "@/lib/supplier-roles";
import { releaseCourierWork } from "@/lib/delivery";
import { OrderError } from "@/lib/orders";
import { INN_TAKEN, resubmitSupplier, saveOrderTerms, saveSalesMode, saveSupplierProfile, saveTerritories } from "@/lib/supplier-settings";
import { saveCourierSchedule, saveCourierSplit, saveSchedule } from "@/lib/delivery-schedule";
import { createMinOrderLimit, deleteMinOrderLimit, updateMinOrderLimit } from "@/lib/min-order";
import { parseSalesMode } from "@/lib/sales-mode";
import { coord, formValues, invalid, opt, parseForm, req, success, type FormState } from "@/lib/forms";

const roleTag = actorRoleTag;

// ───────────── Условия заказа (П5, Л1, П2) ─────────────

const toNum = (v: string) => Number(v.replace(/\s/g, "").replace(",", "."));
const optNum = (msg: string, min: number, max: number, int = false) =>
  opt()
    .refine((v) => {
      if (v === undefined) return true;
      const n = toNum(v);
      return Number.isFinite(n) && n >= min && n <= max && (!int || Number.isInteger(n));
    }, msg)
    .transform((v) => (v === undefined ? null : toNum(v)));

const termsSchema = z.object({
  orderCutoffHour: optNum("Час от 1 до 23", 1, 23, true),
});

export async function updateOrderTermsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const parsed = parseForm(termsSchema, formData);
  if (!parsed.success) return invalid(parsed.error, formData);
  const changed = await saveOrderTerms({ role: ctx.membership.role, supplier: ctx.supplier }, {
    orderCutoffHour: parsed.data.orderCutoffHour,
    creditOverLimitBlock: formData.get("creditOverLimitBlock") === "on",
    skipAssembly: formData.get("skipAssembly") === "on",
  });
  if (changed === 0) return { ok: true, message: "Изменений нет" };
  revalidatePath("/supplier", "layout");
  return success("Условия заказа сохранены");
}

// «Как вы продаёте?» — какие разделы показывать в меню
export async function updateSalesModeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const mode = parseSalesMode(formData.get("salesMode"));
  if (!mode) return { fieldErrors: { salesMode: ["Выберите, как вы продаёте"] } };
  const changed = await saveSalesMode({ role: ctx.membership.role, supplier: ctx.supplier }, mode);
  if (changed === 0) return { ok: true, message: "Изменений нет" };
  revalidatePath("/supplier", "layout");
  return success("Сохранено. Меню обновлено");
}

// ───────────── Профиль (ТЗ п. 9) ─────────────

const profileSchema = z.object({
  displayName: opt(),
  legalName: req(),
  legalAddress: req(),
  companyPhone: req().transform((v, ctx) => {
    const p = normalizePhone(v);
    if (!p) ctx.addIssue({ code: "custom", message: "Телефон в формате +998 90 123-45-67" });
    return p ?? "";
  }),
  email: z.email("Неверный email").trim(),
  website: opt(),
  contactPerson: req(),
  description: opt(),
  officeTerritoryId: req("Выберите регион и город офиса"),
  officeAddress: req(),
  officeLat: coord("Отметьте офис на карте"),
  officeLng: coord("Отметьте офис на карте"),
  // Только если ИНН ещё не указан (поле на форме тогда открыто)
  inn: opt().transform((v, ctx) => {
    if (!v) return undefined;
    const inn = normalizeInn(v);
    if (!inn) ctx.addIssue({ code: "custom", message: "ИНН: 9 цифр (или ПИНФЛ 14 цифр)" });
    return inn ?? undefined;
  }),
});

export async function updateSupplierProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const parsed = parseForm(profileSchema, formData);
  if (!parsed.success) return invalid(parsed.error, formData);
  const d = parsed.data;
  const s = ctx.supplier;
  let logoPath = s.logoPath;
  const logo = formData.get("logo");
  try {
    if (isRealFile(logo)) logoPath = await saveImage(logo, "logos");
  } catch (e) {
    if (e instanceof UploadError) return { fieldErrors: { logo: [e.message] }, values: formValues(formData) };
    throw e;
  }
  let changed;
  try {
    changed = await saveSupplierProfile({ role: ctx.membership.role, supplier: s }, {
      displayName: d.displayName ?? d.legalName,
      legalName: d.legalName,
      legalAddress: d.legalAddress,
      phone: d.companyPhone,
      extraPhones: s.extraPhones,
      email: d.email,
      website: d.website ?? null,
      contactPerson: d.contactPerson,
      description: d.description ?? null,
      officeTerritoryId: d.officeTerritoryId,
      officeAddress: d.officeAddress,
      officeLat: d.officeLat,
      officeLng: d.officeLng,
      logoPath,
      inn: d.inn,
    });
  } catch (e) {
    if (e instanceof OrderError) return { fieldErrors: { [e.message === INN_TAKEN ? "inn" : "officeTerritoryId"]: [e.message] }, values: formValues(formData) };
    throw e;
  }
  if (changed === 0) return { ok: true, message: "Изменений нет" };
  revalidatePath("/supplier", "layout");
  return { ok: true, message: "Профиль сохранён" };
}

// Повторная отправка заявки после запроса сведений или отказа
export async function resubmitSupplierAction() {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const auth = await getAuth();
  if (!(await resubmitSupplier({ role: ctx.membership.role, supplier: ctx.supplier }, auth?.realUser.id ?? null))) redirect("/supplier");
  revalidatePath("/supplier", "layout");
  redirect("/supplier");
}

// ───────────── Территория доставки (ТЗ п. 10) ─────────────

export async function updateTerritoryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  let changed;
  try {
    changed = await saveTerritories({ role: ctx.membership.role, supplier: ctx.supplier }, formData.getAll("territoryIds[]").map(String));
  } catch (e) {
    if (e instanceof OrderError) return { error: e.message };
    throw e;
  }
  revalidatePath("/supplier/territory", "layout");
  if (formData.get("next") === "1") redirect("/supplier/territory/couriers");
  if (changed === 0) return { ok: true, message: "Изменений нет" };
  return { ok: true, message: "Территория доставки сохранена" };
}

// Шаг 2: деление районов между доставщиками (чекбоксы split_<territoryId> = id доставщиков)
export async function saveCourierSplitAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const rows = await db.supplierTerritory.findMany({ where: { supplierId: ctx.supplier.id }, select: { territoryId: true } });
  let changed;
  try {
    changed = await saveCourierSplit(
      { role: ctx.membership.role, supplier: ctx.supplier },
      rows.map((r) => ({ territoryId: r.territoryId, courierIds: formData.getAll(`split_${r.territoryId}`).map(String).filter(Boolean) })),
    );
  } catch (e) {
    if (e instanceof OrderError) return { error: e.message };
    throw e;
  }
  revalidatePath("/supplier/territory", "layout");
  if (formData.get("next") === "1") redirect("/supplier/territory/days");
  return changed === 0 ? { ok: true, message: "Изменений нет" } : success("Районы распределены");
}

const scheduleSchema = z.array(
  z.object({
    territoryId: z.string().min(1),
    courierId: z.string().min(1).nullable(),
    weekdays: z.array(z.number().int().min(1).max(7)).max(7),
  }),
);

// Шаг 3: дни выезда доставщиков по районам (JSON в поле schedule) и время приёма заказов
export async function saveScheduleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const parsed = scheduleSchema.safeParse(JSON.parse(String(formData.get("schedule") ?? "[]")));
  if (!parsed.success) return { error: "Неверные данные расписания" };
  const cutoffRaw = String(formData.get("orderCutoffHour") ?? "");
  const cutoff = cutoffRaw === "" ? null : Number(cutoffRaw);
  if (cutoff !== null && !(Number.isInteger(cutoff) && cutoff >= 1 && cutoff <= 23)) return { error: "Час от 1 до 23" };
  const actor = { role: ctx.membership.role, supplier: ctx.supplier };
  let changed;
  try {
    changed = await saveSchedule(actor, parsed.data);
    const s = ctx.supplier;
    changed += await saveOrderTerms(actor, {
      orderCutoffHour: cutoff,
      creditOverLimitBlock: s.creditOverLimitBlock,
      skipAssembly: s.skipAssembly,
    });
  } catch (e) {
    if (e instanceof OrderError) return { error: e.message };
    throw e;
  }
  revalidatePath("/supplier", "layout");
  return changed === 0 ? { ok: true, message: "Изменений нет" } : success("Расписание сохранено");
}

// Страница доставщика: его районы и дни (JSON в поле places)
export async function saveCourierScheduleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const parsed = z
    .array(z.object({ territoryId: z.string().min(1), weekdays: z.array(z.number().int().min(1).max(7)).max(7) }))
    .safeParse(JSON.parse(String(formData.get("places") ?? "[]")));
  if (!parsed.success) return { error: "Неверные данные расписания" };
  let changed;
  try {
    changed = await saveCourierSchedule({ role: ctx.membership.role, supplier: ctx.supplier }, String(formData.get("courierId") ?? ""), parsed.data);
  } catch (e) {
    if (e instanceof OrderError) return { error: e.message };
    throw e;
  }
  revalidatePath("/supplier", "layout");
  return changed === 0 ? { ok: true, message: "Изменений нет" } : success("Расписание сохранено");
}

// ───────────── Команда: администраторы и доставщики (ТЗ п. 4–6) ─────────────

const memberSchema = z.object({
  fullName: req(),
  phone: req().transform((v, ctx) => {
    const p = normalizePhone(v);
    if (!p) ctx.addIssue({ code: "custom", message: "Телефон в формате +998 90 123-45-67" });
    return p ?? "";
  }),
  // «Дилер» (режим «через дилеров по районам») — это доставщик с отметкой дилера и наценкой
  role: z.enum(["ADMIN", "COURIER", "DEALER"]),
});

export async function addMemberAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (isRepeat(formData)) return REPEATED;
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const parsed = parseForm(memberSchema, formData);
  if (!parsed.success) return invalid(parsed.error, formData);
  const { fullName, phone } = parsed.data;
  const asDealer = parsed.data.role === "DEALER";
  const role: "ADMIN" | "COURIER" = parsed.data.role === "DEALER" ? "COURIER" : parsed.data.role;
  if (!canManageMember(ctx.membership.role, role)) return { error: "Недостаточно прав для добавления этой роли" };
  const markup = asDealer ? parseMarkup(String(formData.get("markup") ?? "").trim() || "0") : 0;
  if (markup === null) return { fieldErrors: { markup: ["Наценка — число от 0 до 500"] }, values: formValues(formData) };

  let user = await db.user.findUnique({ where: { phone } });
  let tempPassword: string | undefined;
  if (user?.isSuperAdmin) return { fieldErrors: { phone: ["Этот телефон нельзя добавить"] } };
  if (user) {
    const existing = await db.supplierMember.findUnique({ where: { supplierId_userId: { supplierId: ctx.supplier.id, userId: user.id } } });
    if (existing) return { fieldErrors: { phone: ["Этот пользователь уже в команде"] }, values: formValues(formData) };
    // Чужого владельца или сотрудника магазина в команду не добавить: согласия он не давал, а после
    // входа попадал бы в кабинет этого поставщика вместо своего магазина (то же правило, что в shop-team.ts)
    if (await db.shopMember.count({ where: { userId: user.id, isActive: true } })) {
      return { fieldErrors: { phone: ["Этот телефон уже зарегистрирован как магазин"] }, values: formValues(formData) };
    }
  } else {
    tempPassword = generateTempPassword();
    user = await db.user.create({ data: { phone, fullName, passwordHash: await hashPassword(tempPassword), mustChangePassword: true } });
  }
  const member = await db.supplierMember.create({ data: { supplierId: ctx.supplier.id, userId: user.id, role } });
  if (asDealer) {
    const d = await db.dealer.upsert({ where: { supplierId_userId: { supplierId: ctx.supplier.id, userId: user.id } }, update: { markupPercent: markup }, create: { supplierId: ctx.supplier.id, userId: user.id, markupPercent: markup } });
    await writeAudit({ entity: "Dealer", entityId: d.id, action: "create", actorRole: roleTag(ctx.membership.role), supplierId: ctx.supplier.id, changes: [{ field: "markupPercent", old: null, new: markup }] });
    revalidatePath("/supplier/dealers");
  }
  await writeAudit({
    entity: "SupplierMember",
    entityId: member.id,
    action: "create",
    actorRole: roleTag(ctx.membership.role),
    supplierId: ctx.supplier.id,
    changes: [{ field: "role", old: null, new: role }, { field: "user", old: null, new: phone }],
  });
  await notifyUsers([user.id], {
    type: "supplier.member",
    title: `Вас добавили в команду «${ctx.supplier.displayName}»`,
    link: role === "COURIER" ? "/courier" : "/supplier",
  });
  revalidatePath("/supplier/team");
  return {
    ...success(""),
    message: tempPassword
      ? `Добавлен ${fullName}. Временный пароль: ${tempPassword} — передайте его сотруднику, при первом входе он задаст свой.`
      : `Добавлен ${fullName}. Этот телефон уже зарегистрирован, сотрудник входит со своим паролем.`,
  };
}

export async function toggleMemberAction(formData: FormData) {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const member = await db.supplierMember.findUnique({ where: { id: String(formData.get("memberId") ?? "") } });
  if (!member || member.supplierId !== ctx.supplier.id || !canManageMember(ctx.membership.role, member.role)) return;
  await db.supplierMember.update({ where: { id: member.id }, data: { isActive: !member.isActive } });
  // Отключённый сотрудник сразу теряет доступ к организации
  if (member.isActive) {
    await db.session.updateMany({ where: { userId: member.userId, activeSupplierId: ctx.supplier.id }, data: { activeSupplierId: null } });
    if (member.role === "COURIER" || member.delivers) await releaseCourierWork(ctx.supplier.id, member.userId, roleTag(ctx.membership.role));
  }
  await writeAudit({
    entity: "SupplierMember",
    entityId: member.id,
    action: member.isActive ? "deactivate" : "activate",
    actorRole: roleTag(ctx.membership.role),
    supplierId: ctx.supplier.id,
    changes: [{ field: "isActive", old: member.isActive, new: !member.isActive }],
  });
  revalidatePath("/supplier/team");
}

// «Сам развожу заказы»: владелец или администратор получает приложение доставщика
// и появляется в списке, кому назначать доставку.
export async function setDeliversAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const member = await db.supplierMember.findUnique({ where: { id: String(formData.get("memberId") ?? "") }, include: { user: true } });
  const self = member?.userId === ctx.auth.user.id;
  if (!member || member.supplierId !== ctx.supplier.id || !canSetDelivers(ctx.membership.role, member.role, self)) return { error: "Недостаточно прав" };
  const delivers = formData.get("delivers") === "1";
  if (delivers === member.delivers) return success("");
  if (!delivers) {
    // Нельзя выключить, пока на сотруднике висят доставки и замены; заказ с запросом отмены
    // после отказа в отмене вернётся к нему же
    const [orders, replacements] = await Promise.all([
      db.order.count({ where: { supplierId: ctx.supplier.id, courierId: member.userId, status: { in: ["ASSIGNED", "IN_TRANSIT", "DELIVERY_PROBLEM", "NEEDS_CONFIRMATION"] } } }),
      db.replacement.count({ where: { supplierId: ctx.supplier.id, courierId: member.userId, status: "ASSIGNED" } }),
    ]);
    if (orders + replacements > 0) return { error: `Сначала завершите или передайте другому доставщику: заказов ${orders}, замен ${replacements}` };
  }
  await db.supplierMember.update({ where: { id: member.id }, data: { delivers } });
  await writeAudit({
    entity: "SupplierMember",
    entityId: member.id,
    action: "delivers.update",
    actorRole: roleTag(ctx.membership.role),
    supplierId: ctx.supplier.id,
    changes: [{ field: "delivers", old: member.delivers, new: delivers }],
  });
  revalidatePath("/supplier", "layout");
  revalidatePath("/courier", "layout");
  if (delivers) return success(self ? "Готово: назначайте доставки на себя и открывайте приложение доставки" : `${member.user.fullName} теперь может развозить заказы`);
  return success(self ? "Вы больше не развозите заказы" : `${member.user.fullName} больше не развозит заказы`);
}

export async function resetMemberPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const member = await db.supplierMember.findUnique({ where: { id: String(formData.get("memberId") ?? "") }, include: { user: true } });
  if (!member || member.supplierId !== ctx.supplier.id || !canManageMember(ctx.membership.role, member.role)) return { error: "Недостаточно прав" };
  // Сбрасывать пароль можно только тем, кто работает только у этого поставщика
  const elsewhere = await db.supplierMember.count({ where: { userId: member.userId, NOT: { supplierId: ctx.supplier.id } } });
  const shops = await db.shopMember.count({ where: { userId: member.userId } });
  if (elsewhere > 0 || shops > 0 || member.user.isSuperAdmin) return { error: "Пользователь работает и в других организациях, пароль он меняет сам" };
  const tempPassword = generateTempPassword();
  await db.user.update({ where: { id: member.userId }, data: { passwordHash: await hashPassword(tempPassword), mustChangePassword: true } });
  await db.session.deleteMany({ where: { userId: member.userId } });
  await writeAudit({ entity: "User", entityId: member.userId, action: "password.reset", actorRole: roleTag(ctx.membership.role), supplierId: ctx.supplier.id });
  return { ok: true, message: `Новый временный пароль для ${member.user.fullName}: ${tempPassword}` };
}

// Переключение организации, если пользователь работает у нескольких поставщиков
export async function switchSupplierAction(formData: FormData) {
  const ctx = await requireSupplier(["OWNER", "ADMIN", "COURIER"]);
  const supplierId = String(formData.get("supplierId") ?? "");
  const m = ctx.memberships.find((x) => x.supplierId === supplierId);
  if (!m) return;
  await db.session.update({ where: { id: ctx.auth.session.id }, data: { activeSupplierId: supplierId } });
  redirect(m.role === "COURIER" ? "/courier" : "/supplier");
}

// Минимальная сумма заказа по районам: лимит с названием, суммой и районами (чекбоксы territoryIds[])
const minOrderSchema = z.object({
  name: req("Введите название лимита"),
  amount: req("Укажите сумму").refine((v) => toNum(v) > 0 && toNum(v) <= 1e12, "Укажите сумму больше нуля").transform(toNum),
  "territoryIds[]": z.array(z.string()).optional(),
});

export async function saveMinOrderLimitAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const parsed = parseForm(minOrderSchema, formData);
  if (!parsed.success) return invalid(parsed.error, formData);
  const actor = { role: ctx.membership.role, supplier: ctx.supplier };
  const input = { name: parsed.data.name, amount: parsed.data.amount, territoryIds: parsed.data["territoryIds[]"] ?? [] };
  const id = String(formData.get("id") ?? "");
  let changed = 1;
  try {
    if (id) changed = await updateMinOrderLimit(actor, id, input);
    else await createMinOrderLimit(actor, input);
  } catch (e) {
    if (e instanceof OrderError) return { error: e.message, values: formValues(formData) };
    throw e;
  }
  revalidatePath("/supplier/territory", "layout");
  if (changed === 0) return { ok: true, message: "Изменений нет" };
  return success(id ? "Лимит сохранён" : "Лимит создан");
}

export async function deleteMinOrderLimitAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  try {
    await deleteMinOrderLimit({ role: ctx.membership.role, supplier: ctx.supplier }, String(formData.get("id") ?? ""));
  } catch (e) {
    if (e instanceof OrderError) return { error: e.message };
    throw e;
  }
  revalidatePath("/supplier/territory", "layout");
  return success("Лимит удалён");
}

// «Настроить плитки»: что показывать на главной (личная настройка сотрудника, меню не меняется)
export async function saveHomeTilesAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const all = ALL_TILES.map((i) => i.href);
  const shown = new Set(formData.getAll("show").map(String));
  const hiddenTiles = all.filter((h) => !shown.has(h));
  await db.supplierMember.update({ where: { id: ctx.membership.id }, data: { hiddenTiles } });
  revalidatePath("/supplier");
  redirect("/supplier");
}
