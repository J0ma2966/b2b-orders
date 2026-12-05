import { createHmac, timingSafeEqual } from "node:crypto";

// Проверка initData Mini App (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app).
// Telegram подписывает данные токеном бота: подделать ID пользователя без токена нельзя.
// Возвращает ID пользователя Telegram (он же ID личного чата с ботом) или null.
export function verifyInitData(initData: string, botToken: string, now = Date.now(), maxAgeSec = 24 * 3600): string | null {
  if (!initData || !botToken || initData.length > 4096) return null;
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(initData);
  } catch {
    return null;
  }
  const hash = params.get("hash") ?? "";
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;
  const check = [...params.entries()]
    .filter(([k]) => k !== "hash")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secret).update(check).digest();
  if (!timingSafeEqual(expected, Buffer.from(hash, "hex"))) return null;
  const authDate = Number(params.get("auth_date"));
  if (!Number.isFinite(authDate) || now / 1000 - authDate > maxAgeSec) return null;
  try {
    const id = (JSON.parse(params.get("user") ?? "null") as { id?: unknown } | null)?.id;
    return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? String(id) : null;
  } catch {
    return null;
  }
}
