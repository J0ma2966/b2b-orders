import { z } from "zod";
import { normalizeInn } from "@/lib/inn";
import { assertSupplierRegistration, createSupplierWithOwner } from "@/lib/registration";
import { api, json, parseFields, readFields } from "@/lib/api/http";
import { checkUpload, confirmAndStore, coordSchema, optTextSchema, phoneSchema, registeredResponse, registrationApiError, resolveRegistrant, textSchema } from "@/lib/api/register";

const supplierSchema = z.object({
  legalName: textSchema(),
  displayName: optTextSchema,
  // Необязательный: пустая строка или отсутствие поля — поставщик без ИНН
  inn: z
    .string()
    .nullish()
    .transform((v, c) => {
      const raw = v?.trim();
      if (!raw) return undefined;
      return normalizeInn(raw) ?? (c.addIssue({ code: "custom", message: "ИНН: 9 цифр (или ПИНФЛ 14 цифр)" }), z.NEVER);
    }),
  legalAddress: textSchema(),
  companyPhone: phoneSchema,
  email: z.email("Неверный email").trim(),
  website: optTextSchema,
  contactPerson: optTextSchema,
  description: optTextSchema,
  officeTerritoryId: textSchema("Выберите регион и город офиса"),
  officeAddress: textSchema(),
  officeLat: coordSchema("Отметьте офис на карте"),
  officeLng: coordSchema("Отметьте офис на карте"),
  // В multipart — строка id через запятую
  territoryIds: z.preprocess(
    (v) => (typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : v),
    z.array(z.string().min(1), { error: "Выберите хотя бы одну территорию доставки" }).min(1, "Выберите хотя бы одну территорию доставки").max(500),
  ),
  // «Как вы продаёте?»: SELF, COURIERS, DEALERS. Необязательно (старые версии приложения) — тогда видны все разделы
  salesMode: z.enum(["SELF", "COURIERS", "DEALERS"], { message: "Выберите, как вы продаёте" }).nullish(),
});

// Заявка поставщика: та же схема, что у магазина (без входа — учётная запись и код; с токеном —
// ещё одна организация). Поставщик создаётся в статусе PENDING, работать можно после проверки
// супер-админом. JSON или multipart/form-data с логотипом (photo).
export const POST = api(async (req) => {
  const { fields, files } = await readFields(req);
  const who = await resolveRegistrant(req, fields);
  const d = parseFields(fields, supplierSchema);
  await assertSupplierRegistration(d).catch(registrationApiError);
  const image = await checkUpload(files("photo"));
  const { path, registrant } = await confirmAndStore(req, who, image, "logos");
  const { supplier, userId } = await createSupplierWithOwner(registrant, d, path);
  return json({ supplierId: supplier.id, ...(await registeredResponse(req, who, userId, { activeSupplierId: supplier.id })) }, 201);
});
