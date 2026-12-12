import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { db } from "@/lib/db";
import { sessionCookieSecure } from "@/lib/auth/cookie-secure";

export const SESSION_COOKIE = "b2b_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_RENEW_MS = 15 * 24 * 60 * 60 * 1000;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

// Первые адреса в X-Forwarded-For пишет сам клиент, им верить нельзя. Последний адрес
// добавляет наш обратный прокси (nginx: proxy_add_x_forwarded_for) — его и берём.
export function clientIp(forwardedFor: string | null, realIp: string | null) {
  const hops = forwardedFor?.split(",").map((s) => s.trim()).filter(Boolean) ?? [];
  return hops.at(-1) || realIp || null;
}

export async function requestMeta() {
  const h = await headers();
  return {
    ip: clientIp(h.get("x-forwarded-for"), h.get("x-real-ip")),
    userAgent: h.get("user-agent"),
  };
}

export async function createSession(
  userId: string,
  context: { activeSupplierId?: string; activeShopId?: string; passwordResetUntil?: Date } = {},
) {
  const { token, expiresAt } = await issueSession(userId, context, await requestMeta());
  await setSessionCookie(token, expiresAt);
}

// Новая сессия без cookie: веб кладёт токен в cookie, мобильное API отдаёт его клиенту
// (заголовок Authorization: Bearer). Сессии общие, поэтому выход, смена пароля и блокировка
// одинаково действуют на сайт и приложение.
export async function issueSession(
  userId: string,
  context: { activeSupplierId?: string; activeShopId?: string; passwordResetUntil?: Date },
  meta: { ip: string | null; userAgent: string | null },
) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const session = await db.session.create({
    data: { tokenHash: hashToken(token), userId, expiresAt, ip: meta.ip, userAgent: meta.userAgent, ...context },
  });
  return { token, expiresAt, session };
}

export async function findSessionByToken(token: string) {
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true, actingAsUser: true },
  });
  if (!session || session.expiresAt < new Date()) return null;
  return session;
}

export async function deleteSessionByToken(token: string) {
  await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}

// Скользящий срок для токенов API: как touchSession, только без cookie
export async function renewSessionIfNeeded(session: { id: string; expiresAt: Date; lastSeenAt: Date }) {
  const now = Date.now();
  const renew = session.expiresAt.getTime() - now < SESSION_RENEW_MS;
  if (!renew && now - session.lastSeenAt.getTime() < 5 * 60_000) return session.expiresAt;
  const expiresAt = renew ? new Date(now + SESSION_TTL_MS) : session.expiresAt;
  await db.session.update({ where: { id: session.id }, data: { expiresAt, lastSeenAt: new Date(now) } });
  return expiresAt;
}

async function setSessionCookie(token: string, expiresAt: Date) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    // Без Secure только на локальных адресах (http://192.168…:3000) — см. cookie-secure.ts
    secure: sessionCookieSecure(process.env, (await headers()).get("host")),
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export function parseBearer(header: string | null) {
  const m = /^Bearer\s+([A-Za-z0-9_-]{20,200})$/.exec((header ?? "").trim());
  return m ? m[1] : null;
}

// Сессия текущего запроса: cookie сайта или токен мобильного API (Authorization: Bearer).
// Благодаря второму общий код (журнал остатков, аудит, события заказа) в обработчиках
// /api/v1 сам знает, кто действует. Токен из заголовка важнее cookie: API проверяет права по
// токену, и журнал должен записать того же человека, даже если клиент прислал и чужую cookie.
export async function readSession() {
  const token = parseBearer((await headers()).get("authorization")) ?? (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return findSessionByToken(token);
}

// Продление сессии вызывается из Server Actions (в рендере cookie менять нельзя).
export async function touchSession(sessionId: string, expiresAt: Date) {
  if (expiresAt.getTime() - Date.now() > SESSION_RENEW_MS) return;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return;
  const next = new Date(Date.now() + SESSION_TTL_MS);
  await db.session.update({ where: { id: sessionId }, data: { expiresAt: next, lastSeenAt: new Date() } });
  await setSessionCookie(token, next);
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  store.delete(SESSION_COOKIE);
}

export async function destroyAllUserSessions(userId: string) {
  await db.session.deleteMany({ where: { userId } });
}

// После входа по одноразовому коду («Забыли пароль?») новый пароль задают без старого — недолго
export function canResetWithoutCurrent(session: { passwordResetUntil: Date | null }) {
  return !!session.passwordResetUntil && session.passwordResetUntil > new Date();
}
