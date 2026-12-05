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
export function schedulePush(notificationIds: string[]) {
  if ((!pushConfigured && !telegramNotifyConfigured()) || notificationIds.length === 0) return;
  setTimeout(() => {
    sendPush(notificationIds).catch((e) => console.error("push", e));
  }, 300);
}

export async function sendPush(ids: string[]) {
  const notes = await db.notification.findMany({ where: { id: { in: ids } }, include: { user: { include: { pushSubscriptions: true, deviceTokens: true } } } });
  const telegram = telegramNotifyConfigured();
  for (const n of notes) {
    const t = makeT(parseLocale(n.user.locale) ?? "ru");
    const chat = telegram ? telegramNotifyChat(n.user) : null;
    if (chat && n.user.telegramNotify && n.user.status === "ACTIVE") {
      await sendTelegramNotification(chat, { title: t(n.title), body: n.body ? t(n.body) : null }, n.link, t(APP_TEXT.openOrder));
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
}
