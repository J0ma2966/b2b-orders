import "server-only";
import { db } from "@/lib/db";
import { actorRoleTag, isDeliverer } from "@/lib/supplier-roles";
import { findSessionByToken, parseBearer, renewSessionIfNeeded } from "@/lib/auth/session";
import { ApiError, unauthorized } from "./http";

export type ApiAuth = Awaited<ReturnType<typeof apiAuth>>;

export function bearerToken(req: Request) {
  return parseBearer(req.headers.get("authorization"));
}

// Вход по токену из заголовка Authorization: Bearer <token>. Токен — та же сессия, что у сайта.
// Режим «от имени» в API не действует: работает только сам владелец токена.
export async function apiAuth(req: Request, opts: { allowTempPassword?: boolean } = {}) {
  const token = bearerToken(req);
  if (!token) throw unauthorized();
  const session = await findSessionByToken(token);
  // Сессия в режиме «от имени» (кабинет супер-админа на сайте) для API не годится
  if (!session || session.user.status !== "ACTIVE" || session.actingAsUserId) throw unauthorized();
  const user = session.user;
  // Пока не сменён временный пароль, доступны только профиль, смена пароля и выход
  if (user.mustChangePassword && !opts.allowTempPassword) {
    throw new ApiError(403, "password_change_required", "Сначала смените временный пароль");
  }
  const expiresAt = await renewSessionIfNeeded(session);
  return { token, session: { ...session, expiresAt }, user };
}

// Организации пользователя и выбранная в этой сессии (как на сайте: getShopContext/getSupplierContext)
export async function memberships(auth: { user: { id: string }; session: { activeShopId: string | null; activeSupplierId: string | null } }) {
  const [shops, suppliers] = await Promise.all([
    db.shopMember.findMany({
      where: { userId: auth.user.id, isActive: true },
      include: { shop: { include: { territory: { select: { id: true, name: true } } } } },
      orderBy: { createdAt: "asc" },
    }),
    db.supplierMember.findMany({
      where: { userId: auth.user.id, isActive: true },
      include: { supplier: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const shop = shops.find((m) => m.shopId === auth.session.activeShopId) ?? shops[0] ?? null;
  const supplier = suppliers.find((m) => m.supplierId === auth.session.activeSupplierId) ?? suppliers[0] ?? null;
  return { shops, suppliers, shop, supplier };
}

export type ShopAuth = Awaited<ReturnType<typeof shopAuth>>;

// Магазин текущего пользователя (выбранный в сессии). owner — действие только для владельца:
// сотрудник собирает корзину и принимает товар, оформление, отмена и долги — у владельца (М6).
export async function shopAuth(req: Request, opts: { owner?: boolean } = {}) {
  const auth = await apiAuth(req);
  const m = await memberships(auth);
  if (!m.shop) throw new ApiError(403, "no_shop", "У вас нет магазина");
  const isOwner = m.shop.role === "OWNER";
  if (opts.owner && !isOwner) throw new ApiError(403, "owner_only", "Это действие доступно только владельцу магазина");
  return { ...auth, shop: m.shop.shop, membership: m.shop, isOwner };
}

export type CourierAuth = Awaited<ReturnType<typeof courierAuth>>;

// Раздел доставки: доставщик или владелец/администратор поставщика, который развозит сам.
// Работа идёт в поставщике, выбранном в сессии (как на сайте).
export async function courierAuth(req: Request) {
  const auth = await apiAuth(req);
  const m = await memberships(auth);
  if (!m.supplier || !isDeliverer(m.supplier)) throw new ApiError(403, "not_courier", "Раздел доставки вам недоступен");
  return { ...auth, supplier: m.supplier.supplier, membership: m.supplier, actorRole: actorRoleTag(m.supplier.role) };
}

export type SupplierAuth = Awaited<ReturnType<typeof supplierAuth>>;

// Кабинет поставщика: владелец или администратор поставщика, выбранного в сессии.
// Поставщик должен быть активен (прошёл проверку и не заблокирован), как на сайте.
// allowInactive — главная, заявка и профиль доступны и до одобрения (как на сайте).
export async function supplierAuth(req: Request, opts: { allowInactive?: boolean } = {}) {
  const auth = await apiAuth(req);
  const m = await memberships(auth);
  if (!m.supplier || m.supplier.role === "COURIER") throw new ApiError(403, "not_supplier", "Кабинет поставщика вам недоступен");
  if (m.supplier.supplier.status !== "ACTIVE" && !opts.allowInactive) throw new ApiError(403, "supplier_inactive", "Поставщик ещё не прошёл проверку или заблокирован");
  return { ...auth, supplier: m.supplier.supplier, membership: m.supplier, actorRole: actorRoleTag(m.supplier.role) };
}
