import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { T } from "@/lib/i18n/core";
import { UNIT_KINDS, unitName } from "@/lib/catalog";
import { allowsFraction, validQty } from "@/lib/order-core";
import { PRODUCT_PHOTO_BYTES } from "@/lib/image-compress";
import { saveImage, UploadError } from "@/lib/storage";
import { fileUrl } from "@/lib/storage-url";
import { MOVEMENT_LABEL } from "@/lib/stock-core";
import type { SupplierAuth } from "./auth";
import { ApiError, parseFields, readFields } from "./http";

// Каталог и склад поставщика для мобильного API.

const num = (v: Prisma.Decimal | number | null | undefined) => (v === null || v === undefined ? 0 : Number(v));
const numOrNull = (v: Prisma.Decimal | number | null | undefined) => (v === null || v === undefined ? null : Number(v));
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;

export const MAX_PHOTOS = 8;
export const PRODUCTS_PAGE_MAX = 500;

type UnitRow = Prisma.ProductUnitGetPayload<object>;
type ProductRow = Prisma.ProductGetPayload<{ include: { units: true } }>;

function unitDto(u: UnitRow, all: UnitRow[], t: T) {
  // «коробка = N шт.»: остаток ведётся в базовой единице, у связанной — число целых коробок
  const base = u.baseUnitId ? all.find((x) => x.id === u.baseUnitId) : null;
  const available = Math.max(0, num(u.physicalQty) - num(u.reservedQty));
  const threshold = numOrNull(u.lowStockThreshold);
  return {
    id: u.id,
    kind: u.kind,
    customName: u.customName,
    label: t(unitName(u)),
    // null — цены нет, в этой единице товар не заказать
    price: numOrNull(u.price),
    isActive: u.isActive,
    physical: num(u.physicalQty),
    reserved: num(u.reservedQty),
    available,
    minOrderQty: num(u.minOrderQty),
    lowStockThreshold: threshold,
    low: !base && threshold !== null && threshold > 0 && available <= threshold,
    fraction: allowsFraction(u.kind),
    baseUnitId: u.baseUnitId,
    baseQty: numOrNull(u.baseQty),
    updatedAt: iso(u.updatedAt),
  };
}

function productDto(p: ProductRow, t: T) {
  const units = [...p.units].sort((a, b) => a.sortOrder - b.sortOrder);
  const updatedAt = units.reduce((m, u) => (u.updatedAt > m ? u.updatedAt : m), p.updatedAt);
  return {
    id: p.id,
    categoryId: p.categoryId,
    name: p.name,
    brand: p.brand,
    description: p.description,
    sku: p.sku,
    weightKg: numOrNull(p.weightKg),
    attributes: Array.isArray(p.attributes) ? (p.attributes as { name: string; value: string }[]) : [],
    photos: p.photoPaths.map((x) => fileUrl(x)!),
    isAvailable: p.isAvailable,
    allowReplacement: p.allowReplacement,
    archived: !!p.archivedAt,
    createdAt: iso(p.createdAt),
    updatedAt: iso(updatedAt),
    units: units.map((u) => unitDto(u, units, t)),
  };
}

export async function categoriesView(ctx: SupplierAuth) {
  const rows = await db.category.findMany({ where: { supplierId: ctx.supplier.id }, include: { _count: { select: { products: { where: { archivedAt: null } } } } }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return rows.map((c) => ({ id: c.id, name: c.name, archived: c.isArchived, products: c._count.products }));
}

// Товары поставщика со всеми единицами, ценами и остатками. since — только изменившиеся
// (описание, цена, остаток); архивные приходят с archived: true, чтобы приложение их скрыло.
export async function productsView(ctx: SupplierAuth, opts: { since?: Date; cursor?: string; limit: number; q?: string; categoryId?: string; archived?: boolean }, t: T) {
  const serverTime = new Date();
  const q = opts.q?.trim();
  const where: Prisma.ProductWhereInput = {
    supplierId: ctx.supplier.id,
    // При сверке нужны и ушедшие в архив; без неё — по умолчанию только действующие
    ...(opts.since ? {} : { archivedAt: opts.archived ? { not: null } : null }),
    ...(opts.categoryId && { categoryId: opts.categoryId }),
    ...(q && { OR: [{ name: { contains: q, mode: "insensitive" } }, { brand: { contains: q, mode: "insensitive" } }, { sku: { contains: q, mode: "insensitive" } }] }),
    ...(opts.since && { OR: [{ updatedAt: { gt: opts.since } }, { units: { some: { updatedAt: { gt: opts.since } } } }] }),
  };
  if (q && opts.since) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { q: ["Поиск и since вместе не работают"] });
  const [rows, categories] = await Promise.all([
    db.product.findMany({ where, include: { units: true }, orderBy: { id: "asc" }, take: opts.limit + 1, ...(opts.cursor && { cursor: { id: opts.cursor }, skip: 1 }) }),
    opts.cursor ? null : categoriesView(ctx),
  ]);
  const page = rows.slice(0, opts.limit);
  return {
    serverTime: iso(serverTime)!,
    products: page.map((p) => productDto(p, t)),
    nextCursor: rows.length > opts.limit ? page[page.length - 1].id : null,
    ...(categories && { categories }),
  };
}

export async function ownProduct(ctx: SupplierAuth, productId: string) {
  const product = await db.product.findUnique({ where: { id: productId }, include: { units: true } });
  if (!product || product.supplierId !== ctx.supplier.id) throw new ApiError(404, "not_found", "Товар не найден");
  return product;
}

export async function ownUnit(ctx: SupplierAuth, unitId: string) {
  const unit = await db.productUnit.findUnique({ where: { id: unitId }, include: { product: true } });
  if (!unit || unit.product.supplierId !== ctx.supplier.id) throw new ApiError(404, "not_found", "Товар не найден");
  return unit;
}

export async function productView(ctx: SupplierAuth, productId: string, t: T) {
  return productDto(await ownProduct(ctx, productId), t);
}

export async function movementsView(unitId: string, opts: { cursor?: string; limit: number }, t: T) {
  // У связанной единицы своего журнала нет — движения идут по базовой
  const unit = await db.productUnit.findUniqueOrThrow({ where: { id: unitId }, select: { baseUnitId: true } });
  const rows = await db.stockMovement.findMany({
    where: { productUnitId: unit.baseUnitId ?? unitId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: opts.limit + 1,
    ...(opts.cursor && { cursor: { id: opts.cursor }, skip: 1 }),
  });
  const page = rows.slice(0, opts.limit);
  const ids = [...new Set(page.map((m) => m.onBehalfOfUserId ?? m.userId).filter((x): x is string => !!x))];
  const users = new Map((await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } })).map((u) => [u.id, u.fullName]));
  return {
    movements: page.map((m) => ({
      id: m.id,
      type: m.type,
      typeText: t(MOVEMENT_LABEL[m.type]),
      physicalDelta: num(m.physicalDelta),
      reservedDelta: num(m.reservedDelta),
      physicalAfter: num(m.physicalAfter),
      reservedAfter: num(m.reservedAfter),
      reason: m.reason,
      userName: users.get(m.onBehalfOfUserId ?? m.userId ?? "") ?? null,
      at: iso(m.createdAt),
    })),
    nextCursor: rows.length > opts.limit ? page[page.length - 1].id : null,
  };
}

// ───────────── Разбор запросов ─────────────

const price = z.number().min(0).max(1e12).nullable();
const qty = z.number().min(0).max(999_999_999);

export const unitInput = z.object({
  kind: z.enum(UNIT_KINDS as [string, ...string[]]),
  // Название для единицы OTHER («другая»)
  customName: z.string().trim().max(50).default(""),
  price: price.default(null),
  // Начальный остаток
  qty: qty.default(0),
});

export function checkUnitInput(u: z.infer<typeof unitInput>) {
  const kind = u.kind as (typeof UNIT_KINDS)[number];
  if (kind === "OTHER" && !u.customName) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { units: ["Укажите название для единицы «другая»"] });
  if (u.qty > 0 && !validQty(kind, u.qty)) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { units: ["Остаток — число не меньше нуля"] });
  return { kind, customName: kind === "OTHER" ? u.customName : "", price: u.price, qty: u.qty };
}

const attributes = z.array(z.object({ name: z.string().trim().min(1).max(100), value: z.string().trim().max(300) })).max(30);
const productFields = {
  name: z.string().trim().min(1, "Введите название").max(200),
  description: z.string().trim().max(5000).nullable(),
  brand: z.string().trim().max(100).nullable(),
  categoryId: z.string().min(1).nullable(),
  weightKg: z.number().min(0).max(100000).nullable(),
  attributes,
  isAvailable: z.boolean(),
  allowReplacement: z.boolean(),
};

export const createProductInput = z.object({
  name: productFields.name,
  description: productFields.description.default(null),
  brand: productFields.brand.default(null),
  categoryId: productFields.categoryId.default(null),
  weightKg: productFields.weightKg.default(null),
  attributes: attributes.default([]),
  isAvailable: z.boolean().default(true),
  allowReplacement: z.boolean().default(true),
  units: z.array(unitInput).min(1, "Добавьте хотя бы одну единицу продажи").max(10),
});

// Изменение товара: передаются только те поля, которые меняются
export const updateProductInput = z.object({
  name: productFields.name.optional(),
  description: productFields.description.optional(),
  brand: productFields.brand.optional(),
  categoryId: productFields.categoryId.optional(),
  weightKg: productFields.weightKg.optional(),
  attributes: attributes.optional(),
  isAvailable: z.boolean().optional(),
  allowReplacement: z.boolean().optional(),
  archived: z.boolean().optional(),
  // Пути фото из поля photos, которые нужно убрать
  removePhotos: z.array(z.string()).max(MAX_PHOTOS).default([]),
});

// Товар с фото: multipart/form-data, где поле data — JSON с полями товара, а photos — файлы.
// Без фото — обычный JSON.
export async function readProductBody<S extends z.ZodType>(req: Request, schema: S): Promise<{ data: z.infer<S>; photos: File[] }> {
  const { fields, files } = await readFields(req);
  let raw: unknown = fields;
  if (typeof fields.data === "string") {
    try {
      raw = JSON.parse(fields.data);
    } catch {
      throw new ApiError(400, "bad_json", "Тело запроса должно быть JSON");
    }
  }
  const photos = files("photos");
  if (photos.length > MAX_PHOTOS) throw new UploadError("Не больше 8 файлов");
  return { data: parseFields(raw, schema), photos };
}

export async function savePhotos(photos: File[]) {
  const paths: string[] = [];
  for (const f of photos) paths.push(await saveImage(f, "products", PRODUCT_PHOTO_BYTES));
  return paths;
}

export async function checkCategory(ctx: SupplierAuth, categoryId: string | null | undefined) {
  if (!categoryId) return;
  const cat = await db.category.findUnique({ where: { id: categoryId } });
  if (!cat || cat.supplierId !== ctx.supplier.id) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { categoryId: ["Неверная категория"] });
}
