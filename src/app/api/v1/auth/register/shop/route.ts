import { z } from "zod";
import { normalizeInn } from "@/lib/inn";
import { assertShopRegistration, createShopWithOwner } from "@/lib/registration";
import { api, json, parseFields, readFields } from "@/lib/api/http";
import { checkUpload, confirmAndStore, coordSchema, optPhoneSchema, optTextSchema, registeredResponse, registrationApiError, resolveRegistrant, textSchema } from "@/lib/api/register";

const shopSchema = z.object({
  name: textSchema(),
  inn: z
    .string()
    .trim()
    .nullish()
    .transform((v, c) => (!v ? undefined : (normalizeInn(v) ?? (c.addIssue({ code: "custom", message: "ИНН: 9 цифр (или ПИНФЛ 14 цифр)" }), z.NEVER)))),
  shopPhone: optPhoneSchema,
  phone2: optPhoneSchema,
  contactName: optTextSchema,
  address: textSchema(),
  territoryId: textSchema("Выберите регион и город"),
  lat: coordSchema("Отметьте магазин на карте"),
  lng: coordSchema("Отметьте магазин на карте"),
});

// Регистрация магазина. Без входа: fullName, phone, password, code (код из POST /auth/register/code,
// если сервер требует подтверждение) и данные магазина → 201 с токеном, как у входа.
// С заголовком Authorization вошедший пользователь добавляет ещё одну точку → 201 с профилем.
// JSON или multipart/form-data с фото витрины (photo). Если ответ потерялся и повтор отвечает
// 409 phone_taken — учётная запись уже создана: войдите тем же телефоном и паролем.
export const POST = api(async (req) => {
  const { fields, files } = await readFields(req);
  const who = await resolveRegistrant(req, fields);
  const d = parseFields(fields, shopSchema);
  await assertShopRegistration(d).catch(registrationApiError);
  const image = await checkUpload(files("photo"));
  const { path, registrant } = await confirmAndStore(req, who, image, "shops");
  const { shop, userId } = await createShopWithOwner(registrant, d, path);
  return json({ shopId: shop.id, ...(await registeredResponse(req, who, userId, { activeShopId: shop.id })) }, 201);
});
