import { z } from "zod";
import { normalizeInn } from "@/lib/inn";
import { normalizePhone } from "@/lib/phone";
import { OrderError } from "@/lib/orders";
import { saveShopProfile } from "@/lib/shop-profile";
import { saveImage, UploadError } from "@/lib/storage";
import { shopAuth } from "@/lib/api/auth";
import { ApiError, api, json, parseFields, readFields, tOf } from "@/lib/api/http";
import { shopProfileDto } from "@/lib/api/shop-profile";

// Данные магазина: смотреть могут все сотрудники, менять — только владелец
export const GET = api(async (req) => {
  const ctx = await shopAuth(req);
  return json({ shop: await shopProfileDto(ctx.shop, ctx, tOf(req)) });
});

const PHONE = "Телефон в формате +998 90 123-45-67";
const text = (msg = "Обязательное поле") => z.string({ error: msg }).trim().min(1, msg).max(500);
const phoneField = z.string({ error: PHONE }).transform((v, c) => normalizePhone(v) ?? (c.addIssue({ code: "custom", message: PHONE }), z.NEVER));
const coord = (msg: string) => z.coerce.number({ error: msg }).refine((n) => Number.isFinite(n) && n !== 0, msg);

const schema = z.object({
  name: text(),
  inn: z
    .string()
    .trim()
    .nullish()
    .transform((v, c) => {
      if (!v) return null;
      return normalizeInn(v) ?? (c.addIssue({ code: "custom", message: "ИНН: 9 цифр (или ПИНФЛ 14 цифр)" }), z.NEVER);
    }),
  phone: phoneField,
  phone2: z
    .string()
    .trim()
    .nullish()
    .transform((v, c) => (!v ? null : (normalizePhone(v) ?? (c.addIssue({ code: "custom", message: PHONE }), z.NEVER)))),
  contactName: text(),
  address: text(),
  territoryId: text("Выберите регион и город"),
  lat: coord("Отметьте магазин на карте"),
  lng: coord("Отметьте магазин на карте"),
});

// Изменить данные магазина (все поля разом). JSON или multipart/form-data с новым фото
// витрины (поле photo; хранятся последние 5). Повтор того же запроса ничего не меняет.
export const PUT = api(async (req) => {
  const ctx = await shopAuth(req, { owner: true });
  const { fields, files } = await readFields(req);
  const d = parseFields(fields, schema);
  const photo = files("photo");
  if (photo.length > 1) throw new UploadError("Не больше одного фото");
  try {
    const r = await saveShopProfile(ctx.shop, d, photo[0] ? await saveImage(photo[0], "shops") : undefined);
    return json({ changed: r.changed, shop: await shopProfileDto(r.shop, ctx, tOf(req)) });
  } catch (e) {
    if (e instanceof OrderError) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { territoryId: [e.message] });
    throw e;
  }
});
