// Защита от двойной отправки формы (двойное нажатие, повтор запроса при плохой сети).
// Кнопка «Сохранить/Добавить/Оформить…» кладёт в форму одноразовый ключ _once, новый после каждой отправки.
// Сервер помнит ключи 15 минут: второй запрос с тем же ключом не создаёт второй товар/заказ/оплату.
import type { FormState } from "./forms";

const TTL = 15 * 60 * 1000;
const seen = new Map<string, number>();

export function isRepeat(formData: FormData): boolean {
  const key = formData.get("_once");
  if (typeof key !== "string" || key.length < 8 || key.length > 64) return false;
  const now = Date.now();
  if (seen.size > 5000) for (const [k, at] of seen) if (now - at > TTL) seen.delete(k);
  const at = seen.get(key);
  if (at && now - at < TTL) return true;
  seen.set(key, now);
  return false;
}

export const REPEATED: FormState = { error: "Это уже отправлено — повторно не сохраняем. Обновите страницу, если не видите результат." };
