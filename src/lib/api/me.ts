import "server-only";
import type { User } from "@/generated/prisma/client";
import { isDeliverer } from "@/lib/supplier-roles";
import { memberships } from "./auth";

// Какой раздел приложения открыть: та же логика, что у сайта (homePathFor), но с учётом
// организации, выбранной в этой сессии.
export type AppSection = "admin" | "supplier" | "courier" | "shop" | "none";

export async function buildMe(auth: { user: User; session: { activeShopId: string | null; activeSupplierId: string | null } }) {
  const m = await memberships(auth);
  const u = auth.user;
  const section: AppSection = u.isSuperAdmin
    ? "admin"
    : m.supplier
      ? m.supplier.role === "COURIER"
        ? "courier"
        : "supplier"
      : m.shop
        ? "shop"
        : "none";
  return {
    user: {
      id: u.id,
      phone: u.phone,
      fullName: u.fullName,
      email: u.email,
      locale: u.locale,
      isSuperAdmin: u.isSuperAdmin,
      mustChangePassword: u.mustChangePassword,
      pushEnabled: u.pushEnabled,
      telegramLinked: !!u.telegramChatId,
    },
    section,
    shops: m.shops.map((s) => ({
      id: s.shopId,
      name: s.shop.name,
      status: s.shop.status,
      role: s.role,
      active: s.id === m.shop?.id,
    })),
    suppliers: m.suppliers.map((s) => ({
      id: s.supplierId,
      name: s.supplier.displayName,
      status: s.supplier.status,
      role: s.role,
      delivers: s.delivers,
      isDeliverer: isDeliverer(s),
      active: s.id === m.supplier?.id,
    })),
  };
}

export async function tokenResponse(
  issued: { token: string; expiresAt: Date; session: { passwordResetUntil: Date | null; activeShopId: string | null; activeSupplierId: string | null } },
  user: User,
) {
  return {
    token: issued.token,
    tokenType: "Bearer" as const,
    expiresAt: issued.expiresAt.toISOString(),
    passwordResetUntil: issued.session.passwordResetUntil?.toISOString() ?? null,
    me: await buildMe({ user, session: issued.session }),
  };
}
