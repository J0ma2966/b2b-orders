import "server-only";
import type { SalesMode } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { isLocalNetworkHost } from "@/lib/auth/cookie-secure";
import { finishLoginAttempt, reserveLoginAttempt } from "@/lib/auth/login-attempts";
import { writeAudit } from "@/lib/audit";
import { notifySuperAdmins } from "@/lib/notify";
import { phoneConfirmChannels, verifyRegisterCode } from "@/lib/login-code";

// Регистрация магазина и поставщика (ТЗ п. 8–13). Общий код сайта и мобильного API:
// лимит регистраций, подтверждение номера кодом, создание организации с владельцем.

// Ошибка регистрации с полем формы, к которому она относится (null — общая)
export class RegistrationError extends Error {
  constructor(
    public field: string | null,
    message: string,
  ) {
    super(message);
  }
}

export type NewAccount = { phone: string; fullName: string; passwordHash: string; locale: string; telegramChatId?: string; phoneVerifiedAt?: Date };
// Либо уже вошедший пользователь, либо новая учётная запись
export type Registrant = { userId: string; account?: undefined } | { userId?: undefined; account: NewAccount };

const REGISTRATIONS_PER_HOUR = 10;

// Защита от массовой регистрации ботами: не больше 10 новых учётных записей в час с одного адреса.
// Локальные адреса не ограничиваем: это проверка в своей сети или прокси без X-Forwarded-For —
// тогда у всех один адрес, и лимит закрыл бы регистрацию для всех.
// Вошедший пользователь добавляет ещё одну организацию (магазин или заявку поставщика): у этой
// ветки нет кода подтверждения, поэтому без лимита любой сотрудник мог создавать сотни
// организаций с фото по 10 МБ подряд и заполнить диск сервера.
const ORGS_PER_DAY = 5;
export const ORG_LIMIT_ERROR = "Слишком много новых организаций за сутки. Попробуйте завтра.";

export async function orgRegistrationLimited(userId: string) {
  const recent = await db.auditLog.count({ where: { action: "register", actorUserId: userId, createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } } });
  return recent >= ORGS_PER_DAY;
}

export async function registrationRateLimited(ip: string | null) {
  if (!ip || isLocalNetworkHost(ip.replace(/^::ffff:/, ""))) return false;
  const recent = await db.auditLog.count({ where: { action: "register", ip, createdAt: { gte: new Date(Date.now() - 3600_000) } } });
  return recent >= REGISTRATIONS_PER_HOUR;
}

// Номер подтверждается кодом, когда на сервере настроен бот Telegram или SMS
export function phoneConfirmationRequired() {
  return phoneConfirmChannels() !== null;
}

// Проверка кода подтверждения номера. Вызывается перед самым созданием учётной записи, после
// проверки всех остальных полей: иначе ошибка в адресе сжигала бы код. Чат Telegram, из которого
// поделились номером, привязывается к новому аккаунту.
export async function confirmRegistrationPhone(account: NewAccount, code: string, ip: string | null) {
  // Общий с входом лимит неудач: код нельзя перебирать
  const attemptId = await reserveLoginAttempt(account.phone, ip);
  if (!attemptId) throw new RegistrationError("phoneCode", "Слишком много неудачных попыток. Попробуйте через 15 минут.");
  const ok = await verifyRegisterCode(account.phone, code);
  await finishLoginAttempt(attemptId, !!ok);
  if (!ok) throw new RegistrationError("phoneCode", "Неверный или устаревший код");
  account.phoneVerifiedAt = new Date();
  if (ok.chatId) {
    // Один чат — один пользователь (как при подключении бота из профиля)
    await db.user.updateMany({ where: { telegramChatId: ok.chatId }, data: { telegramChatId: null } });
    account.telegramChatId = ok.chatId;
  }
}

export async function assertPhoneFree(phone: string) {
  if (await db.user.findUnique({ where: { phone }, select: { id: true } })) {
    throw new RegistrationError("loginPhone", "Этот телефон уже зарегистрирован. Войдите, чтобы продолжить.");
  }
}

export type ShopRegistration = {
  name: string;
  inn?: string;
  shopPhone?: string;
  phone2?: string;
  contactName?: string;
  address: string;
  territoryId: string;
  lat: number;
  lng: number;
};

export async function assertShopRegistration(d: ShopRegistration) {
  const territory = await db.territory.findUnique({ where: { id: d.territoryId } });
  if (!territory || territory.type === "COUNTRY") throw new RegistrationError("territoryId", "Выберите регион и город");
}

// Магазин с владельцем (и учётная запись, если её ещё нет). Возвращает магазин и id пользователя.
export async function createShopWithOwner(who: Registrant, d: ShopRegistration, photoPath?: string) {
  const shop = await db.$transaction(async (tx) => {
    const userId = who.userId ?? (await tx.user.create({ data: who.account! })).id;
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    return tx.shop.create({
      data: {
        name: d.name,
        inn: d.inn,
        phone: d.shopPhone ?? user.phone,
        phone2: d.phone2,
        contactName: d.contactName ?? user.fullName,
        address: d.address,
        lat: d.lat,
        lng: d.lng,
        territoryId: d.territoryId,
        photoPaths: photoPath ? [photoPath] : [],
        members: { create: { userId, role: "OWNER" } },
        statusHistory: { create: { toStatus: "NEW", userId, reason: "Регистрация" } },
      },
      include: { members: true },
    });
  });
  const userId = shop.members[0].userId;
  await writeAudit({ entity: "Shop", entityId: shop.id, action: "register", actorUserId: userId, actorRole: "SHOP", shopId: shop.id });
  return { shop, userId };
}

export type SupplierRegistration = {
  legalName: string;
  displayName?: string;
  inn?: string;
  legalAddress: string;
  companyPhone: string;
  email: string;
  website?: string;
  contactPerson?: string;
  description?: string;
  officeTerritoryId: string;
  officeAddress: string;
  officeLat: number;
  officeLng: number;
  territoryIds: string[];
  // «Как вы продаёте?»; в старом мобильном API не передаётся — тогда видны все разделы
  salesMode?: SalesMode | null;
};

export async function assertSupplierRegistration(d: SupplierRegistration) {
  if (d.territoryIds.length === 0) throw new RegistrationError("territoryIds", "Выберите хотя бы одну территорию доставки");
  if (d.inn && (await db.supplier.findUnique({ where: { inn: d.inn }, select: { id: true } }))) throw new RegistrationError("inn", "Поставщик с таким ИНН уже зарегистрирован");
  const ids = [...new Set(d.territoryIds)];
  const valid = await db.territory.count({ where: { id: { in: ids } } });
  if (valid !== ids.length) throw new RegistrationError(null, "Неверная территория доставки");
  const office = await db.territory.findUnique({ where: { id: d.officeTerritoryId }, select: { id: true } });
  if (!office) throw new RegistrationError("officeTerritoryId", "Выберите регион и город офиса");
}

// Заявка поставщика: организация в статусе «На проверке», владелец, территории доставки.
// Супер-админ получает уведомление о новой заявке.
export async function createSupplierWithOwner(who: Registrant, d: SupplierRegistration, logoPath?: string) {
  const supplier = await db.$transaction(async (tx) => {
    const userId = who.userId ?? (await tx.user.create({ data: who.account! })).id;
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    return tx.supplier.create({
      data: {
        legalName: d.legalName,
        displayName: d.displayName ?? d.legalName,
        inn: d.inn ?? null,
        legalAddress: d.legalAddress,
        phone: d.companyPhone,
        email: d.email,
        website: d.website,
        contactPerson: d.contactPerson ?? user.fullName,
        description: d.description,
        logoPath,
        officeTerritoryId: d.officeTerritoryId,
        officeAddress: d.officeAddress,
        officeLat: d.officeLat,
        officeLng: d.officeLng,
        salesMode: d.salesMode ?? null,
        // Развозит сам — режим доставки включён с первого дня; с доставщиками и дилерами — выключен
        // (включается в «Мои доставки»). Без ответа — как раньше, включён
        members: { create: { userId, role: "OWNER", delivers: d.salesMode ? d.salesMode === "SELF" : true } },
        territories: { create: [...new Set(d.territoryIds)].map((territoryId) => ({ territoryId })) },
        statusHistory: { create: { toStatus: "PENDING", userId, comment: "Заявка подана" } },
      },
      include: { members: true },
    });
  });
  const userId = supplier.members[0].userId;
  await writeAudit({ entity: "Supplier", entityId: supplier.id, action: "register", actorUserId: userId, actorRole: "SUPPLIER_OWNER", supplierId: supplier.id });
  await notifySuperAdmins({
    type: "supplier.application",
    title: "Новая заявка поставщика",
    body: supplier.legalName,
    link: `/admin/suppliers/${supplier.id}`,
    entity: "Supplier",
    entityId: supplier.id,
  });
  return { supplier, userId };
}
