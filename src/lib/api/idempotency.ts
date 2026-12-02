import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { ApiError, json } from "./http";

const KEY = /^[A-Za-z0-9_.:-]{8,100}$/;
export const IDEMPOTENCY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
// Запрос без ответа дольше этого считается оборванным (сервер перезапустили) — ключ освобождается
const STUCK_MS = 60_000;

export type ApiResult = { status: number; body: unknown };

// Выполняет действие один раз на ключ Idempotency-Key. Повтор с тем же ключом получает
// сохранённый ответ (заголовок Idempotent-Replay: true), а не второе действие.
// required — действие без ключа не принимается (оформление заказа).
export async function idempotent(
  req: Request,
  userId: string,
  fn: () => Promise<ApiResult>,
  opts: { required?: boolean } = {},
): Promise<Response> {
  const key = req.headers.get("idempotency-key")?.trim() ?? "";
  if (!key) {
    if (opts.required) throw new ApiError(400, "idempotency_key_required", "Нужен заголовок Idempotency-Key");
    const r = await fn();
    return json(r.body, r.status);
  }
  if (!KEY.test(key)) throw new ApiError(400, "idempotency_key_invalid", "Неверный Idempotency-Key");
  const scope = `${req.method} ${new URL(req.url).pathname}`;

  let record: { id: string };
  try {
    record = await db.apiIdempotency.create({ data: { userId, key, scope }, select: { id: true } });
  } catch (e) {
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    const prev = await db.apiIdempotency.findUnique({ where: { userId_key: { userId, key } } });
    if (!prev) throw new ApiError(409, "request_in_progress", "Запрос ещё выполняется, повторите чуть позже");
    if (prev.scope !== scope) throw new ApiError(400, "idempotency_key_reused", "Этот Idempotency-Key уже использован для другого запроса");
    if (prev.status !== null) return json(prev.response, prev.status, { "Idempotent-Replay": "true" });
    if (Date.now() - prev.createdAt.getTime() < STUCK_MS) {
      throw new ApiError(409, "request_in_progress", "Запрос ещё выполняется, повторите чуть позже");
    }
    // Первый запрос оборвался, не оставив ответа: забираем ключ (условно, чтобы не забрали двое)
    const taken = await db.apiIdempotency.updateMany({ where: { id: prev.id, status: null, createdAt: prev.createdAt }, data: { createdAt: new Date() } });
    if (taken.count === 0) throw new ApiError(409, "request_in_progress", "Запрос ещё выполняется, повторите чуть позже");
    record = { id: prev.id };
  }

  let result: ApiResult;
  try {
    result = await fn();
  } catch (e) {
    // Ответ не сохраняем: приложение исправит данные или повторит запрос с тем же ключом
    await db.apiIdempotency.deleteMany({ where: { id: record.id } });
    throw e;
  }
  await db.apiIdempotency.update({
    where: { id: record.id },
    data: { status: result.status, response: JSON.parse(JSON.stringify(result.body)) as Prisma.InputJsonValue },
  });
  return json(result.body, result.status);
}

export async function purgeIdempotency(now = new Date()) {
  const r = await db.apiIdempotency.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - IDEMPOTENCY_TTL_MS) } } });
  return r.count;
}
