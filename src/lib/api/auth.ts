import "server-only";
import { db } from "@/lib/db";
import { findSessionByToken, renewSessionIfNeeded } from "@/lib/auth/session";
import { ApiError, unauthorized } from "./http";

export type ApiAuth = Awaited<ReturnType<typeof apiAuth>>;

export function bearerToken(req: Request) {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+([A-Za-z0-9_-]{20,200})$/.exec(h.trim());
  return m ? m[1] : null;
}

// Вход по токену из заголовка Authorization: Bearer <token>. Токен — та же сессия, что у сайта.
// Режим «от имени» в API не действует: работает только сам владелец токена.
export async function apiAuth(req: Request, opts: { allowTempPassword?: boolean } = {}) {
  const token = bearerToken(req);
  if (!token) throw unauthorized();
  const session = await findSessionByToken(token);
  if (!session || session.user.status !== "ACTIVE") throw unauthorized();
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
      include: { shop: true },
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
