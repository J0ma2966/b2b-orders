// Описание адресов: уведомления, замены, профиль и сотрудники магазина, справочник территорий.
// Подключается в openapi.ts (отдельный файл, чтобы разделы API можно было дописывать параллельно).

const error = { $ref: "#/components/schemas/Error" };
const ERROR_TEXT: Record<number, string> = {
  400: "Неверные данные (validation_error, upload_rejected, …)",
  401: "Нет входа или токен недействителен",
  403: "Нет доступа (no_shop, owner_only, …)",
  404: "Не найдено",
  409: "request_in_progress — запрос с этим ключом ещё выполняется; phone_taken — номер уже зарегистрирован",
  422: "rejected — отказ бизнес-логики, message можно показать человеку",
};
const errors = (...codes: number[]) =>
  Object.fromEntries(codes.map((c) => [String(c), { description: ERROR_TEXT[c], content: { "application/json": { schema: error } } }]));
const ok = (schema: object, description = "OK") => ({ description, content: { "application/json": { schema } } });
const body = (schema: object) => ({ required: true, content: { "application/json": { schema } } });
const auth = [{ bearer: [] }];
const str = { type: "string" };
const strNull = { type: ["string", "null"] };
const numT = { type: "number" };
const numNull = { type: ["number", "null"] };
const int = { type: "integer" };
const bool = { type: "boolean" };
const dateTime = { type: "string", format: "date-time" };
const dateTimeNull = { type: ["string", "null"], format: "date-time" };
const phone = { type: "string", example: "+998901234567" };
const obj = (properties: object, description?: string) => ({ type: "object", ...(description && { description }), properties });
const arr = (items: object, description?: string) => ({ type: "array", ...(description && { description }), items });
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const pathParam = (name: string) => ({ name, in: "path", required: true, schema: str });
const queryParam = (name: string, description: string, schema: object = str) => ({ name, in: "query", description, schema });
const idempotencyHeader = (required: boolean) => ({
  name: "Idempotency-Key",
  in: "header",
  required,
  description: "Случайный ключ действия (UUID). Повтор запроса с тем же ключом возвращает первый ответ и не выполняет действие второй раз.",
  schema: str,
});
const sinceParam = queryParam("since", "serverTime из прошлого ответа: вернуть только изменившееся с этого момента", dateTime);
const cursorParam = queryParam("cursor", "nextCursor из прошлой страницы");
const limitParam = (def: number, max: number) => queryParam("limit", `По умолчанию ${def}, не больше ${max}`, { type: "integer" });
const binary = { type: "string", format: "binary" };
const withFiles = (properties: Record<string, object>, required: string[], fileFields: Record<string, object>) => ({
  required: true,
  content: {
    "application/json": { schema: { type: "object", required, properties } },
    "multipart/form-data": { schema: { type: "object", required, properties: { ...properties, ...fileFields } } },
  },
});

const reasons = arr(obj({ value: { ...str, description: "Отправляется в reason" }, label: str, needsComment: { ...bool, description: "Для этой причины нужен comment" } }), "Причины замены");

export const moreSchemas = {
  Notification: obj({
    id: str,
    type: { ...str, description: "order.status, replacement.new, cart.ask_owner, …" },
    title: { ...str, description: "На языке запроса" },
    body: strNull,
    link: { ...strNull, description: "Адрес страницы сайта" },
    entity: { ...strNull, description: "Order, Replacement, Supplier, … — какой экран открыть в приложении" },
    entityId: strNull,
    read: bool,
    createdAt: dateTime,
  }),
  ShopReplacement: obj({
    id: str,
    number: int,
    status: { type: "string", enum: ["NEW", "APPROVED", "REJECTED", "ASSIGNED", "DONE", "CREDITED", "CANCELLED"] },
    statusText: str,
    supplierId: str,
    supplierName: str,
    orderId: str,
    orderNumber: int,
    orderItemId: str,
    productName: str,
    unitLabel: str,
    qty: numT,
    reason: str,
    reasonText: { ...str, description: "Причина на языке запроса" },
    comment: strNull,
    photos: arr(str, "Пути к файлам от корня сайта"),
    videos: arr(str),
    decisionComment: { ...strNull, description: "Ответ поставщика" },
    creditedAmount: { ...numNull, description: "Сумма, зачтённая в баланс вместо замены" },
    canCancel: bool,
    createdAt: dateTime,
    decidedAt: dateTimeNull,
    completedAt: dateTimeNull,
    updatedAt: dateTime,
  }),
  ShopProfile: obj({
    id: str,
    name: str,
    inn: strNull,
    phone: str,
    phone2: strNull,
    contactName: str,
    address: str,
    lat: numT,
    lng: numT,
    territoryId: str,
    territoryLabel: { ...str, description: "Регион, город, район одной строкой" },
    photos: arr(str),
    status: { type: "string", enum: ["NEW", "VERIFIED", "FAILED_CHECK"] },
    isBlocked: bool,
    canEdit: { ...bool, description: "Профиль и сотрудников меняет только владелец" },
    createdAt: dateTime,
    updatedAt: dateTime,
  }),
  ShopTeam: obj({
    members: arr(
      obj({
        id: { ...str, description: "memberId" },
        userId: str,
        fullName: str,
        phone,
        role: { type: "string", enum: ["OWNER", "STAFF"] },
        isActive: bool,
        mustChangePassword: { ...bool, description: "Ещё не сменил временный пароль" },
        createdAt: dateTime,
      }),
    ),
  }),
};

const profileFields = {
  name: str,
  inn: { ...strNull, description: "ИНН 9 цифр или ПИНФЛ 14 цифр" },
  phone,
  phone2: { ...phone, type: ["string", "null"] },
  contactName: str,
  address: str,
  territoryId: { ...str, description: "Из GET /territories, selectable = true" },
  lat: numT,
  lng: numT,
};

export const morePaths = {
  "/notifications": {
    get: {
      summary: "Уведомления (все роли)",
      description:
        "Новые сверху. С since — только пришедшие после прошлой синхронизации и unreadIds (до 500 непрочитанных): " +
        "уведомления, которых нет в unreadIds, у себя можно отметить прочитанными.",
      security: auth,
      parameters: [sinceParam, queryParam("unread", "1 — только непрочитанные"), cursorParam, limitParam(50, 100)],
      responses: {
        200: ok(obj({ serverTime: dateTime, unreadCount: int, notifications: arr(ref("Notification")), nextCursor: strNull, unreadIds: arr(str, "Только при since") })),
        ...errors(400, 401),
      },
    },
  },
  "/notifications/read": {
    post: {
      summary: "Отметить уведомления прочитанными",
      description: "{ ids: [...] } или { all: true }. Повтор безопасен.",
      security: auth,
      requestBody: body(obj({ ids: arr(str), all: bool })),
      responses: { 200: ok(obj({ marked: int, unreadCount: int })), ...errors(400, 401) },
    },
  },
  "/territories": {
    get: {
      summary: "Справочник территорий (без входа)",
      description: "Дерево по parentId: страна → регион → город → район. Ответ с ETag: пришлите If-None-Match — если не изменилось, 304 без тела.",
      parameters: [{ name: "If-None-Match", in: "header", schema: str }],
      responses: {
        200: ok(obj({ territories: arr(obj({ id: str, parentId: strNull, name: str, type: { type: "string", enum: ["COUNTRY", "REGION", "CITY", "DISTRICT"] }, selectable: bool })) })),
        304: { description: "Не изменилось" },
      },
    },
  },
  "/shop/profile": {
    get: { summary: "Магазин: данные магазина", security: auth, responses: { 200: ok(obj({ shop: ref("ShopProfile") })), ...errors(401, 403) } },
    put: {
      summary: "Магазин: изменить данные (только владелец)",
      description: "Все поля разом. JSON или multipart/form-data с новым фото витрины (photo; хранятся последние 5). changed = false — изменений не было.",
      security: auth,
      requestBody: withFiles(profileFields, ["name", "phone", "contactName", "address", "territoryId", "lat", "lng"], { photo: binary }),
      responses: { 200: ok(obj({ changed: bool, shop: ref("ShopProfile") })), ...errors(400, 401, 403) },
    },
  },
  "/shop/team": {
    get: { summary: "Магазин: сотрудники (только владелец)", security: auth, responses: { 200: ok(ref("ShopTeam")), ...errors(401, 403) } },
    post: {
      summary: "Магазин: добавить сотрудника",
      description:
        "Новому человеку создаётся учётная запись: tempPassword показать владельцу один раз, при первом входе сотрудник задаст свой. " +
        "tempPassword = null — телефон уже зарегистрирован, сотрудник входит со своим паролем. Пароль не сохраняется: если ответ " +
        "потерялся и повтор отвечает «уже в команде», выдайте новый через reset-password.",
      security: auth,
      requestBody: body({ type: "object", required: ["fullName", "phone"], properties: { fullName: str, phone } }),
      responses: { 201: ok({ allOf: [ref("ShopTeam"), obj({ memberId: str, tempPassword: strNull })] }), ...errors(400, 401, 403) },
    },
  },
  "/shop/team/{memberId}": {
    put: {
      summary: "Магазин: включить или отключить сотрудника",
      description: "Отключённый сразу теряет доступ к магазину. Задаётся состояние, повтор безопасен.",
      security: auth,
      parameters: [pathParam("memberId")],
      requestBody: body({ type: "object", required: ["isActive"], properties: { isActive: bool } }),
      responses: { 200: ok(ref("ShopTeam")), ...errors(400, 401, 403, 404) },
    },
  },
  "/shop/team/{memberId}/reset-password": {
    post: {
      summary: "Магазин: новый временный пароль сотруднику",
      description: "Сессии сотрудника закрываются. Не для тех, кто работает и в других организациях (422).",
      security: auth,
      parameters: [pathParam("memberId")],
      responses: { 200: ok(obj({ memberId: str, fullName: str, tempPassword: str })), ...errors(401, 403, 404, 422) },
    },
  },
  "/shop/cart/ask-owner": {
    post: {
      summary: "Магазин: попросить владельца оформить корзину",
      description: "Для сотрудника: владельцу приходит уведомление. Не чаще раза в 10 минут на корзину — повтор раньше отвечает sent = false.",
      security: auth,
      requestBody: body({ type: "object", required: ["supplierId"], properties: { supplierId: str } }),
      responses: { 200: ok(obj({ sent: bool })), ...errors(400, 401, 403, 422) },
    },
  },
  "/shop/replacements": {
    get: {
      summary: "Магазин: заявки на замену",
      security: auth,
      parameters: [sinceParam, cursorParam, limitParam(50, 100)],
      responses: { 200: ok(obj({ serverTime: dateTime, replacements: arr(ref("ShopReplacement")), nextCursor: strNull, reasons })), ...errors(400, 401, 403) },
    },
    post: {
      summary: "Магазин: новая заявка на замену",
      description:
        "По позиции полученного заказа (что и сколько можно — GET /shop/orders/{id}/replaceable). JSON или multipart/form-data " +
        "с фото (photos, до 4) и видео (videos, 1; MP4/WEBM/MOV до 50 МБ).",
      security: auth,
      parameters: [idempotencyHeader(true)],
      requestBody: withFiles(
        { orderId: str, orderItemId: str, qty: numT, reason: { ...str, description: "value из reasons" }, comment: { ...str, description: "Обязателен для причины «Другое»" } },
        ["orderId", "orderItemId", "qty", "reason"],
        { photos: arr(binary, "Фото JPG/PNG/WEBP"), videos: arr(binary) },
      ),
      responses: { 201: ok(obj({ replacement: ref("ShopReplacement") })), ...errors(400, 401, 403, 409, 422) },
    },
  },
  "/shop/replacements/{id}": {
    get: { summary: "Магазин: заявка на замену", security: auth, parameters: [pathParam("id")], responses: { 200: ok(obj({ replacement: ref("ShopReplacement") })), ...errors(401, 403, 404) } },
  },
  "/shop/replacements/{id}/cancel": {
    post: {
      summary: "Магазин: отменить заявку на замену",
      description: "Пока поставщик её не рассмотрел (canCancel). Повтор для уже отменённой отвечает так же.",
      security: auth,
      parameters: [pathParam("id")],
      responses: { 200: ok(obj({ replacement: ref("ShopReplacement") })), ...errors(401, 403, 404, 422) },
    },
  },
  "/shop/orders/{id}/replaceable": {
    get: {
      summary: "Магазин: что из заказа можно заменить",
      description: "received = false — заказ ещё не получен, замена недоступна.",
      security: auth,
      parameters: [pathParam("id")],
      responses: {
        200: ok(obj({ orderId: str, orderNumber: int, received: bool, items: arr(obj({ orderItemId: str, productName: str, unitLabel: str, maxQty: numT, fraction: bool })), reasons })),
        ...errors(401, 403, 404),
      },
    },
  },
};

const accountFields = {
  fullName: str,
  phone,
  password: { type: "string", minLength: 8 },
  code: { ...str, description: "Код из POST /auth/register/code (если required)" },
  locale: { type: "string", enum: ["ru", "uz"] },
};
const accountRequired = ["fullName", "phone", "password"];
const registered = (idField: string) =>
  ok(
    {
      type: "object",
      description: "Без входа — токен (как у /auth/login) и me; с Authorization — только me",
      properties: { [idField]: str, token: str, tokenType: { const: "Bearer" }, expiresAt: dateTime, passwordResetUntil: dateTimeNull, me: ref("Me") },
    },
    "Зарегистрировано",
  );
const registerDescription =
  "Без входа: учётная запись (fullName, phone, password) и code из POST /auth/register/code, если сервер требует подтверждение. " +
  "С заголовком Authorization вошедший пользователь добавляет ещё одну организацию (поля учётной записи не нужны). " +
  "409 phone_taken при повторе после обрыва связи значит, что учётная запись уже создана: войдите тем же телефоном и паролем. ";

export const registerPaths = {
  "/auth/register/code": {
    get: {
      summary: "Регистрация: нужен ли код и как его получить",
      responses: { 200: ok(obj({ required: { ...bool, description: "false — сервер не подтверждает номер, code не нужен" }, telegram: bool, sms: bool })) },
    },
    post: {
      summary: "Регистрация: получить код подтверждения номера",
      description: "TELEGRAM: открыть botUrl, нажать Start и «Поделиться номером» — бот пришлёт код. 409 phone_taken — номер уже зарегистрирован.",
      requestBody: body({ type: "object", required: ["phone"], properties: { phone, channel: { type: "string", enum: ["TELEGRAM", "SMS"] } } }),
      responses: { 200: ok(obj({ phone, channel: str, botUrl: strNull, retryAfterSec: int })), 409: errors(409)["409"], ...errors(400), 429: { description: "Слишком часто" }, 503: { description: "Не удалось отправить код" } },
    },
  },
  "/auth/register/shop": {
    post: {
      summary: "Регистрация магазина",
      description: registerDescription + "Фото витрины — multipart/form-data, поле photo.",
      requestBody: withFiles(
        {
          ...accountFields,
          name: str,
          inn: { ...str, description: "Необязательно: ИНН 9 цифр или ПИНФЛ 14" },
          shopPhone: { ...phone, description: "Телефон магазина; по умолчанию — телефон владельца" },
          phone2: phone,
          contactName: str,
          address: str,
          territoryId: { ...str, description: "Из GET /territories (selectable)" },
          lat: numT,
          lng: numT,
        },
        [...accountRequired, "name", "address", "territoryId", "lat", "lng"],
        { photo: binary },
      ),
      responses: { 201: registered("shopId"), ...errors(400, 401, 409), 429: { description: "Слишком много регистраций или попыток кода" } },
    },
  },
  "/auth/register/supplier": {
    post: {
      summary: "Заявка поставщика",
      description: registerDescription + "Поставщик создаётся в статусе PENDING и начинает работу после проверки. Логотип — multipart, поле photo; territoryIds в multipart — через запятую.",
      requestBody: withFiles(
        {
          ...accountFields,
          legalName: str,
          displayName: str,
          inn: { ...str, description: "Необязательно: ИНН 9 цифр или ПИНФЛ 14" },
          legalAddress: str,
          companyPhone: phone,
          email: str,
          website: str,
          contactPerson: str,
          description: str,
          officeTerritoryId: str,
          officeAddress: str,
          officeLat: numT,
          officeLng: numT,
          territoryIds: arr(str, "Территории доставки"),
        },
        [...accountRequired, "legalName", "legalAddress", "companyPhone", "email", "officeTerritoryId", "officeAddress", "officeLat", "officeLng", "territoryIds"],
        { photo: binary },
      ),
      responses: { 201: registered("supplierId"), ...errors(400, 401, 409), 429: { description: "Слишком много регистраций или попыток кода" } },
    },
  },
};
