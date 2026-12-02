import "server-only";
import { z } from "zod";
import { makeT, parseLocale, type Locale, type Params } from "@/lib/i18n/core";
import { clientIp } from "@/lib/auth/session";
import { OrderError } from "@/lib/orders";
import { StockError } from "@/lib/stock";

// Общие правила мобильного API (/api/v1), см. docs/api.md:
// ответы — JSON; ошибка — { error: { code, message, fields? } } с HTTP-статусом;
// code — постоянный машинный код, message — текст для человека на языке запроса.

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public params?: Params,
    public fields?: Record<string, string[]>,
    // Дополнительные данные в теле ошибки (например, что изменилось в корзине)
    public data?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const unauthorized = () => new ApiError(401, "unauthorized", "Нужен вход");
export const forbidden = (message = "Нет доступа") => new ApiError(403, "forbidden", message);

// Язык ответа: ?lang=, затем Accept-Language; по умолчанию русский
export function requestLocale(req: Request): Locale {
  const q = parseLocale(new URL(req.url).searchParams.get("lang"));
  if (q) return q;
  const accept = req.headers.get("accept-language") ?? "";
  return /^uz\b/i.test(accept.trim()) ? "uz" : "ru";
}

export function requestMetaOf(req: Request) {
  return {
    ip: clientIp(req.headers.get("x-forwarded-for"), req.headers.get("x-real-ip")),
    userAgent: req.headers.get("user-agent"),
  };
}

const NO_STORE = { "Cache-Control": "no-store" };

export function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, { status, headers: { ...NO_STORE, ...headers } });
}

export function errorResponse(req: Request, e: ApiError) {
  const t = makeT(requestLocale(req));
  const fields = e.fields
    ? Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [k, v.map((m) => t(m))]))
    : undefined;
  return json({ error: { code: e.code, message: t(e.message, e.params), ...(fields && { fields }), ...e.data } }, e.status);
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

// Обёртка обработчика: ошибки API превращаются в JSON, неожиданные — в 500 без подробностей
export function api<C = unknown>(fn: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof ApiError) return errorResponse(req, e);
      // Отказ бизнес-логики (нет остатка, заказ уже в пути…): текст можно показать человеку
      if (e instanceof OrderError || e instanceof StockError) return errorResponse(req, new ApiError(422, "rejected", e.message));
      console.error("[api]", req.method, new URL(req.url).pathname, e);
      return errorResponse(req, new ApiError(500, "internal_error", "Ошибка сервера. Попробуйте позже."));
    }
  };
}

// Тело запроса по схеме zod; ошибки полей — 400 validation_error
export async function readBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError(400, "bad_json", "Тело запроса должно быть JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const fields: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".") || "_";
      (fields[key] ??= []).push(issue.message);
    }
    throw new ApiError(400, "validation_error", "Проверьте данные", undefined, fields);
  }
  return parsed.data;
}

export function queryOf(req: Request) {
  const sp = new URL(req.url).searchParams;
  return {
    str: (k: string) => sp.get(k)?.trim() || undefined,
    int(k: string, def: number, max: number) {
      const v = Number(sp.get(k));
      return Number.isInteger(v) && v > 0 ? Math.min(v, max) : def;
    },
    // Момент прошлой синхронизации (serverTime из прошлого ответа)
    date(k: string) {
      const raw = sp.get(k);
      if (!raw) return undefined;
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { [k]: ["Неверная дата"] });
      return d;
    },
  };
}

export function tOf(req: Request) {
  return makeT(requestLocale(req));
}
