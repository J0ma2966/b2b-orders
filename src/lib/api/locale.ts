import "server-only";
import type { User } from "@/generated/prisma/client";
import { db } from "@/lib/db";

// Язык, выбранный в приложении, сохраняется в профиле (на нём приходят push и уведомления)
export async function saveLocale(user: User, locale: "ru" | "uz" | undefined) {
  if (!locale || locale === user.locale) return user;
  return db.user.update({ where: { id: user.id }, data: { locale } });
}
