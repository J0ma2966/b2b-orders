// Описание мобильного API в формате OpenAPI 3.1. Отдаётся по GET /api/v1/openapi.json —
// его можно открыть в Swagger UI / Postman или сгенерировать по нему клиент для Flutter.
// При добавлении адреса — дополняйте и этот файл (тест проверяет, что все маршруты описаны).

const error = { $ref: "#/components/schemas/Error" };
const errors = (...codes: number[]) =>
  Object.fromEntries(codes.map((c) => [String(c), { description: ERROR_TEXT[c], content: { "application/json": { schema: error } } }]));
const ERROR_TEXT: Record<number, string> = {
  400: "Неверные данные (validation_error, bad_json, …)",
  401: "Нет входа или токен недействителен (unauthorized), неверный пароль/код",
  403: "Нет доступа (forbidden, password_change_required, account_blocked)",
  404: "Не найдено",
  429: "Слишком много попыток",
  503: "Не удалось отправить код",
};
const body = (schema: object) => ({ required: true, content: { "application/json": { schema } } });
const ok = (schema: object, description = "OK") => ({ description, content: { "application/json": { schema } } });
const auth = [{ bearer: [] }];
const okTrue = { type: "object", properties: { ok: { const: true } }, required: ["ok"] };
const phone = { type: "string", example: "+998901234567" };
const locale = { type: "string", enum: ["ru", "uz"], description: "Язык приложения; сохраняется в профиле (push приходят на нём)" };

export const openapi = {
  openapi: "3.1.0",
  info: {
    title: "OptoLink mobile API",
    version: "1.0.0",
    description:
      "API для мобильного приложения OptoLink. Все ответы — JSON. Ошибка: { error: { code, message, fields? } }, " +
      "code — постоянный машинный код, message — текст для человека на языке запроса (?lang=ru|uz или Accept-Language). " +
      "Авторизация: заголовок Authorization: Bearer <token>, токен выдают /auth/login и /auth/code/verify. " +
      "Токен действует 30 дней и продлевается сам при использовании.",
  },
  servers: [{ url: "/api/v1" }],
  components: {
    securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
    schemas: {
      Error: {
        type: "object",
        required: ["error"],
        properties: {
          error: {
            type: "object",
            required: ["code", "message"],
            properties: {
              code: { type: "string", example: "invalid_credentials" },
              message: { type: "string", example: "Неверный телефон или пароль" },
              fields: { type: "object", additionalProperties: { type: "array", items: { type: "string" } } },
            },
          },
        },
      },
      Me: {
        type: "object",
        required: ["user", "section", "shops", "suppliers"],
        properties: {
          user: {
            type: "object",
            properties: {
              id: { type: "string" },
              phone,
              fullName: { type: "string" },
              email: { type: ["string", "null"] },
              locale: { type: "string", enum: ["ru", "uz"] },
              isSuperAdmin: { type: "boolean" },
              mustChangePassword: { type: "boolean", description: "true — сначала POST /me/password" },
              pushEnabled: { type: "boolean" },
              telegramLinked: { type: "boolean" },
            },
          },
          section: {
            type: "string",
            enum: ["admin", "supplier", "courier", "shop", "none"],
            description: "Какой раздел приложения открыть (admin — только на сайте)",
          },
          shops: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                name: { type: "string" },
                status: { type: "string", enum: ["NEW", "VERIFIED", "FAILED_CHECK"] },
                role: { type: "string", enum: ["OWNER", "STAFF"] },
                active: { type: "boolean" },
              },
            },
          },
          suppliers: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                name: { type: "string" },
                status: { type: "string", enum: ["PENDING", "NEEDS_INFO", "ACTIVE", "REJECTED", "BLOCKED"] },
                role: { type: "string", enum: ["OWNER", "ADMIN", "COURIER"] },
                delivers: { type: "boolean" },
                isDeliverer: { type: "boolean", description: "Может работать в разделе доставки" },
                active: { type: "boolean" },
              },
            },
          },
        },
      },
      Token: {
        type: "object",
        required: ["token", "tokenType", "expiresAt", "me"],
        properties: {
          token: { type: "string" },
          tokenType: { const: "Bearer" },
          expiresAt: { type: "string", format: "date-time" },
          passwordResetUntil: {
            type: ["string", "null"],
            format: "date-time",
            description: "После входа по коду: до этого времени новый пароль задаётся без старого",
          },
          me: { $ref: "#/components/schemas/Me" },
        },
      },
    },
  },
  paths: {
    "/health": {
      get: {
        summary: "Проверка связи с сервером",
        responses: { 200: ok({ type: "object", properties: { ok: { const: true }, api: { const: "v1" }, serverTime: { type: "string", format: "date-time" } } }) },
      },
    },
    "/auth/login": {
      post: {
        summary: "Вход по телефону и паролю",
        requestBody: body({ type: "object", required: ["phone", "password"], properties: { phone, password: { type: "string" }, locale } }),
        responses: { 200: ok({ $ref: "#/components/schemas/Token" }), ...errors(400, 401, 403, 429) },
      },
    },
    "/auth/code/request": {
      get: {
        summary: "Какие способы получения кода включены",
        responses: { 200: ok({ type: "object", properties: { telegram: { type: "boolean" }, sms: { type: "boolean" } } }) },
      },
      post: {
        summary: "Запросить код входа",
        description:
          "TELEGRAM: в ответе botUrl — открыть ссылку, нажать Start (в первый раз «Поделиться номером»), бот пришлёт код. " +
          "SMS: код придёт сообщением. Ответ одинаковый для любого номера.",
        requestBody: body({ type: "object", required: ["phone"], properties: { phone, channel: { type: "string", enum: ["TELEGRAM", "SMS"], default: "TELEGRAM" } } }),
        responses: {
          200: ok({ type: "object", properties: { phone, channel: { type: "string" }, botUrl: { type: ["string", "null"] }, retryAfterSec: { type: "integer" } } }),
          ...errors(400, 429, 503),
        },
      },
    },
    "/auth/code/verify": {
      post: {
        summary: "Войти по коду",
        requestBody: body({ type: "object", required: ["phone", "code"], properties: { phone, code: { type: "string", example: "123456" }, locale } }),
        responses: { 200: ok({ $ref: "#/components/schemas/Token" }), ...errors(400, 401, 429) },
      },
    },
    "/auth/logout": {
      post: { summary: "Выйти (токен перестаёт действовать)", security: auth, responses: { 200: ok(okTrue) } },
    },
    "/me": {
      get: { summary: "Профиль и организации", security: auth, responses: { 200: ok({ $ref: "#/components/schemas/Me" }), ...errors(401) } },
    },
    "/me/context": {
      put: {
        summary: "Выбрать магазин или поставщика",
        security: auth,
        requestBody: body({ type: "object", properties: { shopId: { type: "string" }, supplierId: { type: "string" } } }),
        responses: { 200: ok({ $ref: "#/components/schemas/Me" }), ...errors(400, 401, 403, 404) },
      },
    },
    "/me/password": {
      post: {
        summary: "Сменить пароль",
        description: "current не нужен в течение passwordResetUntil после входа по коду. Другие сессии закрываются.",
        security: auth,
        requestBody: body({ type: "object", required: ["password"], properties: { current: { type: "string" }, password: { type: "string", minLength: 8 } } }),
        responses: { 200: ok(okTrue), ...errors(400, 401) },
      },
    },
    "/devices": {
      post: {
        summary: "Сохранить токен push (FCM/APNs)",
        security: auth,
        requestBody: body({ type: "object", required: ["platform", "token"], properties: { platform: { type: "string", enum: ["android", "ios"] }, token: { type: "string" } } }),
        responses: { 200: ok(okTrue), ...errors(400, 401) },
      },
      delete: {
        summary: "Удалить токен push",
        security: auth,
        requestBody: body({ type: "object", required: ["token"], properties: { token: { type: "string" } } }),
        responses: { 200: ok(okTrue), ...errors(400, 401) },
      },
    },
    "/openapi.json": { get: { summary: "Это описание", responses: { 200: ok({ type: "object" }) } } },
  },
} as const;
