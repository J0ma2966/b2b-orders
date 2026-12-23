"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";
import { normalizeInn } from "@/lib/inn";
import { hashPassword, MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import { createSession, requestMeta } from "@/lib/auth/session";
import { getAuth } from "@/lib/auth/current";
import { checkImage, isRealFile, storeImage, UploadError, type CheckedImage } from "@/lib/storage";
import { getLocale } from "@/lib/i18n/server";
import { coord, formValues, invalid, opt, parseForm, req, type FormState } from "@/lib/forms";
import { codeChannels, requestLoginCode } from "@/lib/login-code";
import {
  assertPhoneFree,
  assertShopRegistration,
  assertSupplierRegistration,
  confirmRegistrationPhone,
  createShopWithOwner,
  createSupplierWithOwner,
  phoneConfirmationRequired,
  ORG_LIMIT_ERROR,
  orgRegistrationLimited,
  registrationRateLimited,
  RegistrationError,
  type NewAccount,
  type Registrant,
} from "@/lib/registration";
import { cleanCode } from "@/lib/login-code-core";

const phoneField = (msg = "Телефон в формате +998 90 123-45-67") =>
  req().transform((v, ctx) => {
    const p = normalizePhone(v);
    if (!p) ctx.addIssue({ code: "custom", message: msg });
    return p ?? "";
  });

const optPhone = () =>
  opt().transform((v, ctx) => {
    if (!v) return undefined;
    const p = normalizePhone(v);
    if (!p) ctx.addIssue({ code: "custom", message: "Телефон в формате +998 90 123-45-67" });
    return p ?? undefined;
  });

const accountSchema = z
  .object({
    fullName: req(),
    loginPhone: phoneField(),
    password: z.string().min(MIN_PASSWORD_LENGTH, `Минимум ${MIN_PASSWORD_LENGTH} символов`),
    password2: z.string(),
  })
  .refine((d) => d.password === d.password2, { path: ["password2"], message: "Пароли не совпадают" });

// Создаёт учётную запись или берёт текущую, если пользователь уже вошёл.
async function resolveAccount(formData: FormData) {
  const auth = await getAuth();
  if (auth) {
    if (auth.isImpersonating) return { error: { error: "Недоступно в режиме «от имени»" } as FormState };
    if (await orgRegistrationLimited(auth.user.id)) return { error: { error: ORG_LIMIT_ERROR, values: formValues(formData) } as FormState };
    return { userId: auth.user.id, existing: true as const };
  }
  const parsed = parseForm(accountSchema, formData);
  if (!parsed.success) return { error: invalid(parsed.error, formData) };
  const { ip } = await requestMeta();
  if (await registrationRateLimited(ip)) return { error: { error: "Слишком много регистраций с этого адреса. Попробуйте через час.", values: formValues(formData) } as FormState };
  try {
    await assertPhoneFree(parsed.data.loginPhone);
  } catch (e) {
    return { error: registrationError(e, formData) };
  }
  // Сам код проверяется последним шагом (confirmPhone), после всех остальных полей: иначе
  // ошибка в адресе или на карте сжигала бы код, и его пришлось бы получать заново.
  const phoneCode = phoneConfirmationRequired() ? cleanCode(String(formData.get("phoneCode") ?? "")) : undefined;
  if (phoneCode === null) {
    return { error: { fieldErrors: { phoneCode: ["Подтвердите номер: получите код и введите 6 цифр"] }, values: formValues(formData) } as FormState };
  }
  return {
    phoneCode,
    ip,
    account: {
      fullName: parsed.data.fullName,
      phone: parsed.data.loginPhone,
      passwordHash: await hashPassword(parsed.data.password),
      locale: await getLocale(),
    } as NewAccount,
  };
}

function registrationError(e: unknown, formData: FormData): FormState {
  if (!(e instanceof RegistrationError)) throw e;
  const values = formValues(formData);
  return e.field ? { fieldErrors: { [e.field]: [e.message] }, values } : { error: e.message, values };
}

// Проверка кода подтверждения номера перед самым созданием учётной записи
async function confirmPhone(acc: { phoneCode?: string; ip?: string | null; account?: NewAccount }, formData: FormData): Promise<FormState | null> {
  if (!acc.account || acc.phoneCode === undefined) return null;
  try {
    await confirmRegistrationPhone(acc.account, acc.phoneCode, acc.ip ?? null);
    return null;
  } catch (e) {
    return registrationError(e, formData);
  }
}

const registrant = (acc: { userId?: string; account?: NewAccount }): Registrant => (acc.userId ? { userId: acc.userId } : { account: acc.account! });

export type RegisterCodeState = { ok?: boolean; botUrl?: string | null; channel?: "TELEGRAM" | "SMS"; error?: string; errorParams?: Record<string, string | number>; sentAt?: number };

// Кнопка «Получить код» в форме регистрации
export async function requestRegisterCodeAction(rawPhone: string, wanted?: "TELEGRAM" | "SMS"): Promise<RegisterCodeState> {
  if (await getAuth()) return { error: "Вы уже вошли" };
  const phone = normalizePhone(String(rawPhone ?? ""));
  if (!phone) return { error: "Телефон в формате +998 90 123-45-67" };
  const channels = codeChannels();
  const channel = wanted === "SMS" && channels.sms ? "SMS" : channels.telegram ? "TELEGRAM" : "SMS";
  const { ip } = await requestMeta();
  const r = await requestLoginCode(phone, channel, ip, "REGISTER");
  if (!r.ok) return { error: r.error, errorParams: r.retryInSec ? { n: r.retryInSec } : undefined };
  return { ok: true, botUrl: r.botUrl, channel, sentAt: Date.now() };
}

// ───────────── Магазин (ТЗ п. 11–13) ─────────────

const shopSchema = z.object({
  name: req(),
  inn: opt().transform((v, ctx) => {
    if (!v) return undefined;
    const inn = normalizeInn(v);
    if (!inn) ctx.addIssue({ code: "custom", message: "ИНН: 9 цифр (или ПИНФЛ 14 цифр)" });
    return inn ?? undefined;
  }),
  shopPhone: optPhone(),
  phone2: optPhone(),
  contactName: opt(),
  address: req(),
  territoryId: req("Выберите регион и город"),
  lat: coord("Отметьте магазин на карте"),
  lng: coord("Отметьте магазин на карте"),
});

export async function registerShopAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const acc = await resolveAccount(formData);
  if (acc.error) return acc.error;
  const parsed = parseForm(shopSchema, formData);
  if (!parsed.success) return invalid(parsed.error, formData);
  const d = parsed.data;
  const values = formValues(formData);

  try {
    await assertShopRegistration(d);
  } catch (e) {
    return registrationError(e, formData);
  }

  // Файл проверяется заранее, а на диск пишется только после кода подтверждения: иначе запросы
  // с неверным кодом оставляли бы файлы до 10 МБ каждый и могли заполнить диск сервера
  let photoImage: CheckedImage | undefined;
  const photo = formData.get("photo");
  try {
    if (isRealFile(photo)) photoImage = await checkImage(photo);
  } catch (e) {
    if (e instanceof UploadError) return { fieldErrors: { photo: [e.message] }, values };
    throw e;
  }

  const phoneError = await confirmPhone(acc, formData);
  if (phoneError) return phoneError;
  const photoPath = photoImage ? await storeImage(photoImage, "shops") : undefined;

  const { shop, userId } = await createShopWithOwner(registrant(acc), d, photoPath);
  if (acc.userId) {
    const auth = await getAuth();
    if (auth) await db.session.update({ where: { id: auth.session.id }, data: { activeShopId: shop.id } });
  } else {
    await createSession(userId, { activeShopId: shop.id });
  }
  redirect("/shop");
}

// ───────────── Поставщик (ТЗ п. 8–10) ─────────────

const supplierSchema = z.object({
  legalName: req(),
  displayName: opt(),
  // ИНН (STIR) необязателен: у начинающего поставщика его может не быть
  inn: opt().transform((v, ctx) => {
    if (!v) return undefined;
    const inn = normalizeInn(v);
    if (!inn) ctx.addIssue({ code: "custom", message: "ИНН: 9 цифр (или ПИНФЛ 14 цифр)" });
    return inn ?? undefined;
  }),
  legalAddress: req(),
  companyPhone: phoneField(),
  email: z.email("Неверный email").trim(),
  website: opt(),
  contactPerson: opt(),
  description: opt(),
  officeTerritoryId: req("Выберите регион и город офиса"),
  officeAddress: req(),
  officeLat: coord("Отметьте офис на карте"),
  officeLng: coord("Отметьте офис на карте"),
  "territoryIds[]": z.array(z.string()).min(1, "Выберите хотя бы одну территорию доставки"),
  salesMode: z.enum(["SELF", "COURIERS", "DEALERS"], { message: "Выберите, как вы продаёте" }),
});

export async function registerSupplierAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const acc = await resolveAccount(formData);
  if (acc.error) return acc.error;
  if (!formData.has("territoryIds[]")) formData.set("territoryIds[]", "");
  const parsed = parseForm(supplierSchema, formData);
  if (!parsed.success) return invalid(parsed.error, formData);
  const d = parsed.data;
  const values = formValues(formData);
  const territoryIds = d["territoryIds[]"].filter(Boolean);
  if (territoryIds.length === 0) return { fieldErrors: { territoryIds: ["Выберите хотя бы одну территорию доставки"] }, values };

  try {
    await assertSupplierRegistration({ ...d, territoryIds });
  } catch (e) {
    return registrationError(e, formData);
  }

  // Файл проверяется заранее, а на диск пишется только после кода подтверждения: иначе запросы
  // с неверным кодом оставляли бы файлы до 10 МБ каждый и могли заполнить диск сервера
  let logoImage: CheckedImage | undefined;
  const logo = formData.get("logo");
  try {
    if (isRealFile(logo)) logoImage = await checkImage(logo);
  } catch (e) {
    if (e instanceof UploadError) return { fieldErrors: { logo: [e.message] }, values };
    throw e;
  }

  const phoneError = await confirmPhone(acc, formData);
  if (phoneError) return phoneError;
  const logoPath = logoImage ? await storeImage(logoImage, "logos") : undefined;

  const { supplier, userId } = await createSupplierWithOwner(registrant(acc), { ...d, territoryIds }, logoPath);
  if (acc.userId) {
    const auth = await getAuth();
    if (auth) await db.session.update({ where: { id: auth.session.id }, data: { activeSupplierId: supplier.id } });
  } else {
    await createSession(userId, { activeSupplierId: supplier.id });
  }
  redirect("/supplier");
}
