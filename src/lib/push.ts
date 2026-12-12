import "server-only";
import webpush from "web-push";
import { db } from "@/lib/db";
import { makeT, parseLocale } from "@/lib/i18n/core";
import { nativePushConfigured, sendNativePush } from "@/lib/native-push";
import { pushAgent, pushEndpointIsSafe } from "@/lib/ssrf-resolve";
import { APP_TEXT, sendTelegramNotification, telegramNotifyChat, telegramNotifyConfigured } from "@/lib/telegram-notify";

// Web Push (ТЗ п. 57). Без ключей VAPID push отключён, внутренние уведомления работают всегда.
const pub = process.env.VAPID_PUBLIC_KEY;
const priv = process.env.VAPID_PRIVATE_KEY;
const webPushConfigured = !!(pub && priv);
export const pushConfigured = webPushConfigured || nativePushConfigured.android || nativePushConfigured.ios;
if (webPushConfigured) webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:admin@example.uz", pub!, priv!);

export function vapidPublicKey() {
  return pub ?? null;
}

// Отправляется после фиксации транзакции: если уведомление откатилось вместе с операцией, push не уйдёт.
// Здесь же — сообщение в Telegram-бот (для iPhone без приложения это и есть push).
//
// Уведомления создаются внутри транзакции, а отправка запускается сразу. Долгая транзакция
// (оформление заказа с резервом многих позиций) ещё не зафиксирована через 300 мс — строк в базе
// пока не видно, и раньше такие уведомления молча терялись (в том числе «Новый заказ» в Telegram).
// Теперь ненайденные проверяются ещё несколько раз; откатившиеся так и не появятся — их не шлём.
const RETRY_MS = [300, 1500, 5000, 15000, 45000];

export function schedulePush(notificationIds: string[]) {
  if ((!pushConfigured && !telegramNotifyConfigured()) || notificationIds.length === 0) return;
  const attempt = (ids: string[], step: number) => {
    setTimeout(() => {
      sendPush(ids)
        .then((missing) => {
          if (missing.length > 0 && step + 1 < RETRY_MS.length) attempt(missing, step + 1);
        })
        .catch((e) => console.error("push", e));
    }, RETRY_MS[step]);
  };
  attempt(notificationIds, 0);
}

// Возвращает id уведомлений, которых в базе пока нет (транзакция ещё не зафиксирована)
export async function sendPush(ids: string[]): Promise<string[]> {
  const notes = await db.notification.findMany({ where: { id: { in: ids } }, include: { user: { include: { pushSubscriptions: true, deviceTokens: true } } } });
  const found = new Set(notes.map((n) => n.id));
  const telegram = telegramNotifyConfigured();
  for (const n of notes) {
    const t = makeT(parseLocale(n.user.locale) ?? "ru");
    const chat = telegram ? telegramNotifyChat(n.user) : null;
    if (chat && n.user.telegramNotify && n.user.status === "ACTIVE") {
      await sendTelegramNotification(n.user, { title: t(n.title), body: n.body ? t(n.body) : null }, n.link, t(APP_TEXT.openOrder), t);
    }
    if (!n.user.pushEnabled || !pushConfigured) continue;
    // Мобильное приложение (Android, iOS)
    await sendNativePush(n.user.deviceTokens, { title: t(n.title), body: t(n.body), url: n.link ?? "/notifications" });
    if (!webPushConfigured) continue;
    for (const s of n.user.pushSubscriptions) {
      // Перед обращением к адресу подписки убеждаемся, что он ведёт на публичный хост, а не
      // во внутреннюю сеть (защита от SSRF, в т. ч. если имя хоста резолвится в приватный IP).
      if (!(await pushEndpointIsSafe(s.endpoint))) {
        await db.pushSubscription.delete({ where: { id: s.id } }).catch(() => null);
        continue;
      }
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ title: t(n.title), body: t(n.body), url: n.link ?? "/notifications" }),
          // Агент проверяет адрес, к которому реально идёт соединение (см. ssrf-resolve.ts)
          { TTL: 3600, agent: pushAgent },
        );
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        // Подписка больше не действует
        if (code === 404 || code === 410) await db.pushSubscription.delete({ where: { id: s.id } }).catch(() => null);
      }
    }
  }
  return ids.filter((id) => !found.has(id));
}
