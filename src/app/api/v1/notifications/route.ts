import { apiAuth } from "@/lib/api/auth";
import { api, json, queryOf, tOf } from "@/lib/api/http";
import { NOTIFICATIONS_PAGE_MAX, notificationsView } from "@/lib/api/notifications";

// Уведомления пользователя, новые сверху. ?since= — пришедшие после прошлой синхронизации
// (и unreadIds — все непрочитанные), ?unread=1 — только непрочитанные, ?cursor= — следующая страница.
export const GET = api(async (req) => {
  const auth = await apiAuth(req);
  const q = queryOf(req);
  const unread = q.str("unread");
  return json(
    await notificationsView(
      auth.user.id,
      { since: q.date("since"), cursor: q.str("cursor"), limit: q.int("limit", 50, NOTIFICATIONS_PAGE_MAX), unread: unread === "1" || unread === "true" },
      tOf(req),
    ),
  );
});
