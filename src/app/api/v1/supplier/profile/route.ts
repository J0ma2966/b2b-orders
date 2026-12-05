import { z } from "zod";
import { db } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";
import { saveOrderTerms, saveSupplierProfile } from "@/lib/supplier-settings";
import { supplierAuth } from "@/lib/api/auth";
import { api, json, readBody, tOf } from "@/lib/api/http";
import { profileView } from "@/lib/api/supplier-more";

// Профиль компании и условия заказа (как страница «Профиль компании» на сайте)
export const GET = api(async (req) => {
  const ctx = await supplierAuth(req, { allowInactive: true });
  return json({ profile: await profileView(ctx, ctx.supplier, tOf(req)) });
});

const PHONE_MSG = "Телефон в формате +998 90 123-45-67";
const phone = z.string().transform((v, c) => {
  const p = normalizePhone(v);
  if (!p) c.addIssue({ code: "custom", message: PHONE_MSG });
  return p ?? "";
});
const text = (max = 300) => z.string().trim().min(1, "Обязательное поле").max(max);
const optText = (max = 2000) => z.string().trim().max(max).nullable().transform((v) => v || null);
const coord = z.number({ error: "Отметьте офис на карте" }).refine((n) => Number.isFinite(n) && n !== 0, "Отметьте офис на карте");

// Все поля по желанию: меняются только переданные
const schema = z
  .object({
    displayName: text(),
    legalName: text(),
    legalAddress: text(500),
    phone,
    // Дополнительные телефоны компании (до 5)
    extraPhones: z.array(phone).max(5, "Не больше 5 телефонов"),
    email: z.email("Неверный email").trim(),
    website: optText(300),
    contactPerson: text(),
    description: optText(),
    officeTerritoryId: z.string().min(1, "Выберите регион и город офиса"),
    officeAddress: text(500),
    officeLat: coord,
    officeLng: coord,
    // Условия заказа
    minOrderTotal: z.number().min(0, "Укажите сумму числом").max(1e12).nullable(),
    orderCutoffHour: z.number().int("Час от 1 до 23").min(1, "Час от 1 до 23").max(23, "Час от 1 до 23").nullable(),
    creditOverLimitBlock: z.boolean(),
    skipAssembly: z.boolean(),
  })
  .partial();

// Изменить профиль и условия заказа. ИНН здесь не меняется (только администратор платформы),
// логотип — PUT /supplier/profile/logo. Запрос задаёт итог, его можно повторять.
export const PUT = api(async (req) => {
  const ctx = await supplierAuth(req, { allowInactive: true });
  const body = await readBody(req, schema);
  const s = ctx.supplier;
  const actor = { role: ctx.membership.role, supplier: s };
  let changed = 0;
  const { minOrderTotal, orderCutoffHour, creditOverLimitBlock, skipAssembly, ...p } = body;
  if (Object.keys(p).length > 0) {
    const extraPhones = p.extraPhones ? [...new Set(p.extraPhones)] : s.extraPhones;
    changed += await saveSupplierProfile(actor, {
      displayName: p.displayName ?? s.displayName,
      legalName: p.legalName ?? s.legalName,
      legalAddress: p.legalAddress ?? s.legalAddress,
      phone: p.phone ?? s.phone,
      extraPhones,
      email: p.email ?? s.email,
      website: p.website !== undefined ? p.website : s.website,
      contactPerson: p.contactPerson ?? s.contactPerson,
      description: p.description !== undefined ? p.description : s.description,
      officeTerritoryId: p.officeTerritoryId ?? s.officeTerritoryId ?? "",
      officeAddress: p.officeAddress ?? s.officeAddress,
      officeLat: p.officeLat ?? s.officeLat ?? 0,
      officeLng: p.officeLng ?? s.officeLng ?? 0,
      logoPath: s.logoPath,
    });
  }
  if ([minOrderTotal, orderCutoffHour, creditOverLimitBlock, skipAssembly].some((v) => v !== undefined)) {
    const fresh = await db.supplier.findUniqueOrThrow({ where: { id: s.id } });
    changed += await saveOrderTerms(
      { role: ctx.membership.role, supplier: fresh },
      {
        minOrderTotal: minOrderTotal !== undefined ? minOrderTotal : fresh.minOrderTotal === null ? null : Number(fresh.minOrderTotal),
        orderCutoffHour: orderCutoffHour !== undefined ? orderCutoffHour : fresh.orderCutoffHour,
        creditOverLimitBlock: creditOverLimitBlock ?? fresh.creditOverLimitBlock,
        skipAssembly: skipAssembly ?? fresh.skipAssembly,
      },
    );
  }
  const after = await db.supplier.findUniqueOrThrow({ where: { id: s.id } });
  return json({ changed: changed > 0, profile: await profileView(ctx, after, tOf(req)) });
});
