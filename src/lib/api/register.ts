import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { hashPassword, MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import { issueSession } from "@/lib/auth/session";
import { cleanCode } from "@/lib/login-code-core";
import { normalizePhone } from "@/lib/phone";
import {
  assertPhoneFree,
  confirmRegistrationPhone,
  ORG_LIMIT_ERROR,
  orgRegistrationLimited,
  phoneConfirmationRequired,
  registrationRateLimited,
  RegistrationError,
  type NewAccount,
  type Registrant,
} from "@/lib/registration";
import { checkImage, storeImage, UploadError, type CheckedImage } from "@/lib/storage";
import { apiAuth } from "./auth";
import { ApiError, parseFields, requestMetaOf } from "./http";
import { buildMe, tokenResponse } from "./me";

// Регистрация через мобильное API: общий порядок для магазина и поставщика —
// учётная запись (или уже вошедший по токену), проверка полей организации, файл, код, создание.

const PHONE = "Телефон в формате +998 90 123-45-67";
export const phoneSchema = z.string({ error: PHONE }).transform((v, c) => normalizePhone(v) ?? (c.addIssue({ code: "custom", message: PHONE }), z.NEVER));
export const optPhoneSchema = z
  .string()
  .trim()
  .nullish()
  .transform((v, c) => (!v ? undefined : (normalizePhone(v) ?? (c.addIssue({ code: "custom", message: PHONE }), z.NEVER))));
export const textSchema = (msg = "Обязательное поле") => z.string({ error: msg }).trim().min(1, msg).max(500);
export const optTextSchema = z
  .string()
  .trim()
  .max(2000)
  .nullish()
  .transform((v) => v || undefined);
export const coordSchema = (msg: string) => z.coerce.number({ error: msg }).refine((n) => Number.isFinite(n) && n !== 0, msg);

const accountSchema = z.object({
  fullName: textSchema(),
  phone: phoneSchema,
  password: z.string({ error: `Минимум ${MIN_PASSWORD_LENGTH} символов` }).min(MIN_PASSWORD_LENGTH, `Минимум ${MIN_PASSWORD_LENGTH} символов`),
  code: z.string().optional(),
  locale: z.enum(["ru", "uz"]).optional(),
});

// Ошибки общей логики регистрации → ответ API. Поле loginPhone сайта в API называется phone,
// phoneCode — code.
export function registrationApiError(e: unknown): never {
  if (e instanceof RegistrationError) {
    if (e.field === "loginPhone") throw new ApiError(409, "phone_taken", e.message, undefined, { phone: [e.message] });
    if (e.message === "Слишком много неудачных попыток. Попробуйте через 15 минут.") throw new ApiError(429, "too_many_attempts", e.message);
    if (e.field === "phoneCode") throw new ApiError(400, "invalid_code", e.message, undefined, { code: [e.message] });
    if (e.field) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { [e.field]: [e.message] });
    throw new ApiError(400, "validation_error", e.message);
  }
  throw e;
}

type Who = { kind: "existing"; userId: string; sessionId: string } | { kind: "new"; account: NewAccount; code?: string };

// Кто регистрирует: с заголовком Authorization — вошедший пользователь добавляет ещё одну
// организацию; без него — новая учётная запись (имя, телефон, пароль, код подтверждения).
export async function resolveRegistrant(req: Request, fields: Record<string, unknown>): Promise<Who> {
  if (req.headers.get("authorization")) {
    const auth = await apiAuth(req);
    if (await orgRegistrationLimited(auth.user.id)) throw new ApiError(429, "too_many_registrations", ORG_LIMIT_ERROR);
    return { kind: "existing", userId: auth.user.id, sessionId: auth.session.id };
  }
  const d = parseFields(fields, accountSchema);
  const { ip } = requestMetaOf(req);
  if (await registrationRateLimited(ip)) throw new ApiError(429, "too_many_registrations", "Слишком много регистраций с этого адреса. Попробуйте через час.");
  await assertPhoneFree(d.phone).catch(registrationApiError);
  let code: string | undefined;
  if (phoneConfirmationRequired()) {
    code = cleanCode(d.code ?? "") ?? undefined;
    if (!code) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { code: ["Подтвердите номер: получите код и введите 6 цифр"] });
  }
  return { kind: "new", code, account: { fullName: d.fullName, phone: d.phone, passwordHash: await hashPassword(d.password), locale: d.locale ?? "ru" } };
}

// Файл проверяется до кода, а на диск пишется только после него
export async function checkUpload(files: File[]): Promise<CheckedImage | undefined> {
  if (files.length > 1) throw new UploadError("Не больше одного фото");
  return files[0] ? checkImage(files[0]) : undefined;
}

// Последний шаг перед созданием: код подтверждения номера (для новой учётной записи)
export async function confirmAndStore(req: Request, who: Who, image: CheckedImage | undefined, folder: string) {
  if (who.kind === "new" && who.code) await confirmRegistrationPhone(who.account, who.code, requestMetaOf(req).ip).catch(registrationApiError);
  const path = image ? await storeImage(image, folder) : undefined;
  const registrant: Registrant = who.kind === "existing" ? { userId: who.userId } : { account: who.account };
  return { path, registrant };
}

// Ответ после регистрации: новой учётной записи — токен (как у входа), вошедшему — обновлённый профиль
export async function registeredResponse(req: Request, who: Who, userId: string, context: { activeShopId?: string; activeSupplierId?: string }) {
  if (who.kind === "existing") {
    const session = await db.session.update({ where: { id: who.sessionId }, data: context });
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    return { me: await buildMe({ user, session }) };
  }
  const issued = await issueSession(userId, context, requestMetaOf(req));
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  return tokenResponse(issued, user);
}
