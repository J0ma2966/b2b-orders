import "server-only";
import type { Notification, Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { T } from "@/lib/i18n/core";

// Уведомления (колокольчик) для мобильного API. Общие для всех ролей: магазин, поставщик, доставщик.

export const NOTIFICATIONS_PAGE_MAX = 100;
// Сколько непрочитанных id отдавать при синхронизации: приложению хватает, чтобы погасить
// у себя прочитанные на сайте или с другого телефона
const UNREAD_IDS_MAX = 500;

function notificationDto(n: Notification, t: T) {
  return {
    id: n.id,
    type: n.type,
    title: t(n.title),
    body: n.body ? t(n.body) : null,
    // Ссылка сайта (/shop/orders/…): по entity и entityId приложение открывает свой экран
    link: n.link,
    entity: n.entity,
    entityId: n.entityId,
    read: !!n.readAt,
    createdAt: n.createdAt.toISOString(),
  };
}

// Список новых сверху. since — только пришедшие после прошлой синхронизации, плюс unreadIds:
// всё, чего в нём нет, у себя можно считать прочитанным.
export async function notificationsView(userId: string, opts: { since?: Date; cursor?: string; limit: number; unread?: boolean }, t: T) {
  const serverTime = new Date();
  const where: Prisma.NotificationWhereInput = {
    userId,
    ...(opts.since && { createdAt: { gt: opts.since } }),
    ...(opts.unread && { readAt: null }),
  };
  const rows = await db.notification.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: opts.limit + 1,
    ...(opts.cursor && { cursor: { id: opts.cursor }, skip: 1 }),
  });
  const page = rows.slice(0, opts.limit);
  const [unreadCount, unread] = await Promise.all([
    db.notification.count({ where: { userId, readAt: null } }),
    opts.since
      ? db.notification.findMany({ where: { userId, readAt: null }, orderBy: { createdAt: "desc" }, take: UNREAD_IDS_MAX, select: { id: true } })
      : null,
  ]);
  return {
    serverTime: serverTime.toISOString(),
    unreadCount,
    notifications: page.map((n) => notificationDto(n, t)),
    nextCursor: rows.length > opts.limit ? page[page.length - 1].id : null,
    ...(unread && { unreadIds: unread.map((u) => u.id) }),
  };
}

// Отметить прочитанными: конкретные или все. Повтор ничего не меняет.
export async function markNotificationsRead(userId: string, target: { ids?: string[]; all?: boolean }) {
  const where: Prisma.NotificationWhereInput = { userId, readAt: null, ...(!target.all && { id: { in: target.ids ?? [] } }) };
  const r = await db.notification.updateMany({ where, data: { readAt: new Date() } });
  const unreadCount = await db.notification.count({ where: { userId, readAt: null } });
  return { marked: r.count, unreadCount };
}
