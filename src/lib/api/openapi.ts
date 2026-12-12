// Описание мобильного API в формате OpenAPI 3.1. Отдаётся по GET /api/v1/openapi.json —
// его можно открыть в Swagger UI / Postman или сгенерировать по нему клиент для Flutter.
// При добавлении адреса — дополняйте и этот файл (тест проверяет, что все маршруты описаны).

import { morePaths, moreSchemas, registerPaths } from "./openapi-more";
import { officePaths, officeSchemas } from "./openapi-office";
import { supplierMorePaths, supplierMoreSchemas } from "./openapi-supplier-more";

const error = { $ref: "#/components/schemas/Error" };
const errors = (...codes: number[]) =>
  Object.fromEntries(codes.map((c) => [String(c), { description: ERROR_TEXT[c], content: { "application/json": { schema: error } } }]));
const ERROR_TEXT: Record<number, string> = {
  400: "Неверные данные (validation_error, bad_json, …)",
  401: "Нет входа или токен недействителен (unauthorized), неверный пароль/код",
  403: "Нет доступа (forbidden, password_change_required, account_blocked)",
  404: "Не найдено",
  409: "cart_changed — корзина изменилась (error.changes, error.carts); request_in_progress — запрос с этим ключом ещё выполняется",
  422: "rejected — отказ бизнес-логики, message можно показать человеку (нет остатка, заказ уже в пути…)",
  429: "Слишком много попыток",
  503: "Не удалось отправить код",
};
const body = (schema: object) => ({ required: true, content: { "application/json": { schema } } });
const ok = (schema: object, description = "OK") => ({ description, content: { "application/json": { schema } } });
const auth = [{ bearer: [] }];
const okTrue = { type: "object", properties: { ok: { const: true } }, required: ["ok"] };
const phone = { type: "string", example: "+998901234567" };
const locale = { type: "string", enum: ["ru", "uz"], description: "Язык приложения; сохраняется в профиле (push приходят на нём)" };

const str = { type: "string" };
const strNull = { type: ["string", "null"] };
const numT = { type: "number" };
const numNull = { type: ["number", "null"] };
const int = { type: "integer" };
const bool = { type: "boolean" };
const dateTime = { type: "string", format: "date-time" };
const dateTimeNull = { type: ["string", "null"], format: "date-time" };
const dayNull = { type: ["string", "null"], format: "date", example: "2026-12-05" };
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

const shopSchemas = {
  Supplier: obj({
    id: str,
    name: str,
    description: strNull,
    logo: { ...strNull, description: "Путь к файлу от корня сайта (/files/…)" },
    phone: str,
    ordersDisabled: { ...bool, description: "Поставщик временно не принимает заказы" },
    minOrderTotal: { ...numNull, description: "Минимальная сумма заказа в район магазина (лимит поставщика для этого района); null — без минимума" },
    minOrderLimitName: { ...strNull, description: "Название лимита поставщика, например «Город»" },
    deliveryDates: { type: ["array", "null"], items: { type: "string", format: "date" }, description: "Если не null — дату доставки выбирают только из этого списка" },
    deliveryWeekdays: { type: "array", items: { type: "integer", minimum: 1, maximum: 7 }, description: "Дни доставки в район магазина: 1 — понедельник … 7 — воскресенье; пустой список — каждый день" },
    orderCutoffHour: { type: ["integer", "null"], description: "Приём заказов до этого часа (Ташкент): позже — доставка на день позже; null — без ограничения" },
    nextDeliveryDate: { type: ["string", "null"], format: "date", description: "Ближайшая дата, на которую можно заказать" },
    updatedAt: dateTime,
  }),
  Unit: obj({
    id: str,
    label: { ...str, description: "Название единицы на языке запроса: шт, кг, коробка…" },
    kind: str,
    price: numT,
    available: { ...numT, description: "Доступный остаток (физический минус резерв)" },
    minOrderQty: { ...numT, description: "Минимум для заказа; 0 — без минимума" },
    fraction: { ...bool, description: "Можно дробное количество (кг, литры)" },
    baseUnitId: { ...strNull, description: "Единица считается в другой («коробка = N шт.»), остаток общий" },
    baseQty: numNull,
  }),
  Product: obj({
    id: str,
    supplierId: str,
    categoryId: strNull,
    name: str,
    brand: strNull,
    description: strNull,
    sku: strNull,
    weightKg: { ...numNull, description: "Вес, кг" },
    attributes: arr(obj({ name: str, value: str })),
    photos: arr(str, "Пути к файлам от корня сайта (/files/…)"),
    allowReplacement: bool,
    createdAt: dateTime,
    updatedAt: dateTime,
    units: arr(ref("Unit")),
  }),
  Promotion: obj(
    { id: str, name: str, triggerUnitId: str, triggerQty: numT, giftUnitId: str, giftQty: numT, giftName: strNull, giftUnitLabel: strNull, repeatable: bool, endsAt: dateTime },
    "Акция: при покупке triggerQty единиц triggerUnitId — в подарок giftQty единиц giftUnitId",
  ),
  CartItem: obj({
    id: str,
    unitId: str,
    productId: str,
    name: str,
    unitLabel: str,
    photo: strNull,
    qty: numT,
    price: { ...numT, description: "Текущая цена — по ней оформится заказ" },
    addedPrice: { ...numT, description: "Цена на момент добавления в корзину" },
    priceChanged: bool,
    lineTotal: numT,
    available: numT,
    minOrderQty: numT,
    fraction: bool,
    unavailable: { ...bool, description: "Товар снят с продажи; при оформлении будет убран" },
  }),
  Cart: obj({
    supplierId: str,
    supplierName: str,
    supplierLogo: { ...strNull, description: "Логотип поставщика (/files/…)" },
    updatedAt: dateTime,
    items: arr(ref("CartItem")),
    total: numT,
    bonuses: arr(obj({ name: str, unitLabel: str, qty: numT, promotion: str }), "Подарки по акциям, которые добавятся при оформлении"),
    minOrderTotal: numNull,
    deliveryDates: { type: ["array", "null"], items: { type: "string", format: "date" } },
    payment: {
      type: ["object", "null"],
      description: "Долг и кредит у этого поставщика; только владельцу магазина",
      properties: { balance: numT, creditAllowed: bool, creditLimit: numNull, required: { ...numT, description: "Сколько нужно оплатить при получении" }, overLimit: numT },
    },
    blockers: arr(
      { type: "string", enum: ["shop_blocked", "supplier_unavailable", "orders_disabled", "below_min_total", "over_credit_limit", "owner_only"] },
      "Почему сейчас нельзя оформить; пустой список — можно",
    ),
  }),
  OrderSummary: obj({
    id: str,
    number: { type: ["integer", "null"] },
    status: {
      type: "string",
      enum: ["PLACED", "ACCEPTED", "ASSEMBLING", "READY", "ASSIGNED", "IN_TRANSIT", "DELIVERED", "COMPLETED", "CANCELLED_BY_SHOP", "CANCELLED_BY_SUPPLIER", "REJECTED", "NOT_DELIVERED", "PARTIALLY_ACCEPTED", "NEEDS_CONFIRMATION", "DELIVERY_PROBLEM"],
    },
    statusText: { ...str, description: "Статус словами на языке запроса" },
    closed: bool,
    supplierId: str,
    supplierName: str,
    supplierLogo: { ...strNull, description: "Логотип поставщика (/files/…)" },
    total: numT,
    itemsCount: { type: "integer" },
    paymentMethod: { type: ["string", "null"], enum: ["CASH", "CARD", "TRANSFER", null] },
    deliveryDate: dayNull,
    placedAt: dateTimeNull,
    updatedAt: dateTime,
    mark: { type: ["string", "null"], enum: ["changed", "updated", null], description: "changed — поставщик изменил заказ; updated — есть новые события" },
  }),
  Order: {
    allOf: [
      ref("OrderSummary"),
      obj({
        comment: strNull,
        deliveryAddress: strNull,
        contactName: strNull,
        contactPhone: strNull,
        supplierPhone: str,
        courier: { type: ["object", "null"], properties: { name: str, phone: str } },
        acceptedAt: dateTimeNull,
        inTransitAt: dateTimeNull,
        deliveredAt: dateTimeNull,
        completedAt: dateTimeNull,
        cancelledAt: dateTimeNull,
        cancelledBy: strNull,
        cancelReason: strNull,
        cancelRequestedAt: dateTimeNull,
        cancelRequestReason: strNull,
        problemReason: strNull,
        problemNote: strNull,
        qrPayload: { ...strNull, description: "Текст QR-кода, который магазин показывает доставщику при получении (пока заказ в пути)" },
        items: arr(
          obj({
            id: str,
            unitId: str,
            kind: { type: "string", enum: ["REGULAR", "FORCED", "BONUS"], description: "FORCED — добавлена поставщиком, BONUS — подарок по акции" },
            name: str,
            unitLabel: str,
            price: numT,
            qty: numT,
            lineTotal: numT,
            deliveredQty: numNull,
            acceptedQty: numNull,
            promotion: strNull,
          }),
        ),
        receipt: {
          type: ["object", "null"],
          description: "Итог приёмки и оплаты — после получения заказа. Поля balance* — только владельцу",
          properties: { orderedTotal: numNull, correctionTotal: numT, receivedAmount: numNull, receivedMethod: strNull, paidToOrder: numNull, paidToDebt: numNull, overpaid: numNull, orderDebt: numNull, balanceBefore: numNull, balanceAfter: numNull, balanceNow: numNull },
        },
        events: arr(obj({ id: str, type: str, text: str, comment: strNull, actor: str, at: dateTime }), "История заказа, новые сверху"),
        can: obj({ cancel: bool, requestCancel: bool, repeat: bool }, "Какие действия сейчас доступны"),
      }),
    ],
  },
  DebtAccount: obj({
    supplierId: str,
    supplierName: str,
    supplierLogo: { ...strNull, description: "Логотип поставщика (/files/…)" },
    balance: { ...numT, description: "> 0 — долг магазина, < 0 — переплата" },
    creditAllowed: bool,
    creditLimit: numNull,
    paymentTermDays: { type: ["integer", "null"] },
    dueDate: dateTimeNull,
    overdueAmount: numT,
    overdueDays: { type: "integer" },
    updatedAt: dateTime,
    entries: arr(
      obj({
        id: str,
        type: { type: "string", enum: ["ORDER_CHARGE", "ORDER_PAYMENT", "DEBT_PAYMENT", "CORRECTION"] },
        amount: numT,
        balanceAfter: numT,
        paymentMethod: strNull,
        comment: strNull,
        orderId: strNull,
        orderNumber: { type: ["integer", "null"] },
        occurredAt: dateTime,
      }),
    ),
  }),
};

const carts = arr(ref("Cart"));
const shopPaths = {
  "/shop/suppliers": {
    get: { summary: "Магазин: доступные поставщики", security: auth, responses: { 200: ok(obj({ suppliers: arr(ref("Supplier")) })), ...errors(401, 403) } },
  },
  "/shop/delivery-days": {
    get: {
      summary: "Магазин: дни доставки",
      description: "Ближайшие 7 дней с сегодняшнего: какие поставщики приезжают в район магазина (canOrder — на эту дату ещё можно заказать); и каждый поставщик со своими днями.",
      security: auth,
      responses: {
        200: ok(
          obj({
            days: arr(obj({ date: { type: "string", format: "date" }, weekday: int, suppliers: arr(obj({ id: str, name: str, logo: strNull, canOrder: bool })) })),
            suppliers: arr(obj({ id: str, name: str, logo: strNull, deliveryWeekdays: arr(int), orderCutoffHour: { type: ["integer", "null"] }, nextDeliveryDate: { type: ["string", "null"], format: "date" }, minOrderTotal: { type: ["number", "null"], description: "Минимальная сумма заказа в район; null — без минимума" } })),
          }),
        ),
        ...errors(401, 403),
      },
    },
  },
  "/shop/suppliers/{id}/catalog": {
    get: {
      summary: "Магазин: каталог поставщика",
      description:
        "Первая загрузка: без since, страницами по cursor, пока nextCursor не станет null; сохраните serverTime первого ответа. " +
        "Обновление: с since=serverTime — приходят только товары, у которых менялись описание, цена или остаток, и visibleIds — " +
        "все товары, которые сейчас продаются (остальные удалите у себя). supplier, categories, promotions, favoriteIds и visibleIds " +
        "приходят только с первой страницей (без cursor).",
      security: auth,
      parameters: [
        pathParam("id"),
        sinceParam,
        queryParam("cursor", "nextCursor из прошлой страницы"),
        queryParam("limit", "Товаров на странице, по умолчанию 200, не больше 500", { type: "integer" }),
        queryParam("q", "Поиск по названию и бренду"),
        queryParam("categoryId", "Только эта категория"),
      ],
      responses: {
        200: ok(
          obj({
            serverTime: dateTime,
            products: arr(ref("Product")),
            nextCursor: strNull,
            supplier: ref("Supplier"),
            categories: arr(obj({ id: str, name: str, sortOrder: { type: "integer" } })),
            promotions: arr(ref("Promotion")),
            favoriteIds: arr(str),
            visibleIds: arr(str),
          }),
        ),
        ...errors(400, 401, 403, 404),
      },
    },
  },
  "/shop/products/{id}": {
    get: { summary: "Магазин: один товар со свежими ценой и остатком", security: auth, parameters: [pathParam("id")], responses: { 200: ok(obj({ product: ref("Product") })), ...errors(401, 403, 404) } },
  },
  "/shop/favorites/{productId}": {
    put: { summary: "Магазин: добавить товар в «Мои товары»", security: auth, parameters: [pathParam("productId")], responses: { 200: ok(obj({ ok: bool, favorite: bool })), ...errors(401, 403, 404) } },
    delete: { summary: "Магазин: убрать товар из «Моих товаров»", security: auth, parameters: [pathParam("productId")], responses: { 200: ok(obj({ ok: bool, favorite: bool })), ...errors(401, 403) } },
  },
  "/shop/cart": {
    get: {
      summary: "Магазин: корзины (по одной на поставщика)",
      security: auth,
      responses: { 200: ok(obj({ carts, checkoutDefaults: obj({ deliveryAddress: str, contactName: str, contactPhone: str }) })), ...errors(401, 403) },
    },
    put: {
      summary: "Магазин: задать количество товаров в корзине",
      description:
        "qty — сколько должно стать в корзине (0 — убрать), а не «добавить ещё». Поэтому запрос безопасно повторять и отправлять " +
        "пачкой после работы без связи. Больше остатка — урезается (clamped), меньше минимума — поднимается (raised). " +
        "Ошибка по одной позиции не отменяет остальные: смотрите results.",
      security: auth,
      requestBody: body(obj({ items: { ...arr(obj({ supplierId: str, unitId: str, qty: numT })), minItems: 1, maxItems: 200 } })),
      responses: { 200: ok(obj({ results: arr(obj({ unitId: str, ok: bool, qty: numT, clamped: bool, raised: bool, error: str })), carts })), ...errors(400, 401, 403) },
    },
    delete: {
      summary: "Магазин: очистить корзину",
      security: auth,
      parameters: [queryParam("supplierId", "Только корзину этого поставщика; без параметра — все")],
      responses: { 200: ok(obj({ removed: { type: "integer" }, carts })), ...errors(401, 403) },
    },
  },
  "/shop/orders": {
    get: {
      summary: "Магазин: заказы",
      security: auth,
      parameters: [
        queryParam("filter", "active — в работе, closed — закрытые, all — все (по умолчанию) или конкретный статус"),
        sinceParam,
        queryParam("cursor", "nextCursor из прошлой страницы"),
        queryParam("limit", "По умолчанию 30, не больше 100", { type: "integer" }),
      ],
      responses: { 200: ok(obj({ serverTime: dateTime, activeCount: { type: "integer" }, orders: arr(ref("OrderSummary")), nextCursor: strNull })), ...errors(400, 401, 403) },
    },
    post: {
      summary: "Магазин: оформить заказ из корзины поставщика",
      description:
        "Только владелец магазина. Перед оформлением сервер заново проверяет цены и остатки: если что-то изменилось, заказ не " +
        "оформляется (409 cart_changed), корзина приводится к актуальному виду, изменения перечислены в error.changes. " +
        "Покажите их человеку и отправьте оформление ещё раз.",
      security: auth,
      parameters: [idempotencyHeader(true)],
      requestBody: body({
        type: "object",
        required: ["supplierId", "paymentMethod", "deliveryAddress", "contactName", "contactPhone"],
        properties: {
          supplierId: str,
          paymentMethod: { type: "string", enum: ["CASH", "CARD", "TRANSFER"] },
          deliveryAddress: str,
          contactName: str,
          contactPhone: phone,
          deliveryDate: { type: "string", format: "date", description: "Желаемая дата; если у поставщика есть deliveryDates — одна из них" },
          comment: str,
          itemIds: arr(str, "Оформить только эти позиции корзины; остальные останутся в корзине"),
        },
      }),
      responses: { 201: ok(obj({ order: ref("Order"), bonusNotes: arr(str) }), "Заказ оформлен, товар зарезервирован"), ...errors(400, 401, 403, 409, 422) },
    },
  },
  "/shop/orders/{id}": {
    get: { summary: "Магазин: заказ целиком", security: auth, parameters: [pathParam("id")], responses: { 200: ok(obj({ order: ref("Order") })), ...errors(401, 403, 404) } },
  },
  "/shop/orders/{id}/cancel": {
    post: {
      summary: "Магазин: отменить заказ",
      description: "Только владелец. До начала доставки заказ отменяется сразу (result = cancelled); когда заказ в пути — поставщику уходит запрос на отмену (result = requested).",
      security: auth,
      parameters: [pathParam("id"), idempotencyHeader(false)],
      requestBody: body({ type: "object", required: ["reason"], properties: { reason: str } }),
      responses: { 200: ok(obj({ result: { type: "string", enum: ["cancelled", "requested"] }, order: ref("Order") })), ...errors(400, 401, 403, 404, 409, 422) },
    },
  },
  "/shop/orders/{id}/forced": {
    post: {
      summary: "Магазин: ответ на обязательную продажу",
      description: "Только владелец, когда forcedState = pending. accept — товары поставщика входят в заказ, заказ идёт дальше; reject — заказ отменяется целиком, резерв снимается.",
      security: auth,
      parameters: [pathParam("id"), idempotencyHeader(false)],
      requestBody: body({ type: "object", required: ["decision"], properties: { decision: { type: "string", enum: ["accept", "reject"] } } }),
      responses: { 200: ok(obj({ result: { type: "string", enum: ["accepted", "rejected"] }, order: ref("Order") })), ...errors(400, 401, 403, 404, 409, 422) },
    },
  },
  "/shop/orders/{id}/repeat": {
    post: {
      summary: "Магазин: повторить заказ (товары в корзину по текущим ценам)",
      security: auth,
      parameters: [pathParam("id"), idempotencyHeader(false)],
      responses: { 200: ok(obj({ supplierId: str, added: { type: "integer" }, notes: arr(str, "Что добавить не получилось"), carts })), ...errors(401, 403, 409, 422) },
    },
  },
  "/shop/debts": {
    get: {
      summary: "Магазин: задолженность по поставщикам",
      description: "Только владелец магазина.",
      security: auth,
      parameters: [queryParam("entries", "Сколько последних операций по каждому поставщику, по умолчанию 50, не больше 200", { type: "integer" })],
      responses: { 200: ok(obj({ totalDebt: numT, accounts: arr(ref("DebtAccount")) })), ...errors(401, 403) },
    },
  },
};

const money = { type: "string", enum: ["CASH", "CARD", "TRANSFER"] };
const multipart = (properties: object, required: string[] = []) => ({
  required: true,
  content: {
    "application/json": { schema: { type: "object", required, properties } },
    "multipart/form-data": { schema: { type: "object", required, properties: { ...properties, photos: arr({ type: "string", format: "binary" }, "Фото JPG/PNG/WEBP") } } },
  },
});

const courierSchemas = {
  Delivery: obj(
    {
      id: str,
      number: { type: "integer" },
      status: { type: "string", enum: ["ASSIGNED", "IN_TRANSIT", "NEEDS_CONFIRMATION", "DELIVERY_PROBLEM", "COMPLETED", "PARTIALLY_ACCEPTED", "NOT_DELIVERED", "CANCELLED_BY_SHOP", "CANCELLED_BY_SUPPLIER"] },
      statusText: str,
      closed: { ...bool, description: "Доставка завершена, действий больше нет" },
      shop: obj({ id: str, name: str, address: str, phone: str, phone2: strNull, lat: numNull, lng: numNull }),
      deliveryAddress: str,
      deliveryLat: numNull,
      deliveryLng: numNull,
      contactName: str,
      contactPhone: str,
      comment: strNull,
      deliveryDate: dayNull,
      paymentMethod: money,
      total: { ...numT, description: "Сумма заказа; после приёмки — по принятому" },
      items: arr(
        obj({
          id: str,
          kind: { type: "string", enum: ["REGULAR", "FORCED", "BONUS"], description: "BONUS — подарок, бесплатно" },
          name: str,
          unitLabel: str,
          price: numT,
          qty: numT,
          fraction: { ...bool, description: "Количество может быть дробным (кг, л)" },
          deliveredQty: numNull,
          acceptedQty: numNull,
        }),
      ),
      account: {
        type: ["object", "null"],
        description: "Счёт магазина у поставщика: нужен на приёмке, чтобы знать, можно ли оставить долг",
        properties: { balance: { ...numT, description: ">0 — долг магазина, <0 — предоплата" }, creditAllowed: bool, creditLimit: numNull, overdue: bool },
      },
      cancelRequestReason: { ...strNull, description: "Магазин просит отмену — ждать решения поставщика" },
      problemReason: { type: ["string", "null"], enum: ["CLOSED", "NO_MONEY", "REFUSED", "ADDRESS", "OTHER", null] },
      problemNote: strNull,
      problemPhotos: arr(str),
      assignedAt: dateTimeNull,
      inTransitAt: dateTimeNull,
      completedAt: dateTimeNull,
      updatedAt: dateTime,
      receipt: { type: ["object", "null"], description: "Итог приёмки", properties: { orderedTotal: numNull, receivedAmount: numNull, receivedMethod: { type: ["string", "null"] }, orderDebt: numNull } },
      can: obj({ start: bool, confirm: bool, problem: bool, notDelivered: bool }, "Какие кнопки показывать"),
    },
    "Доставка: заказ глазами доставщика",
  ),
  CourierReplacement: obj(
    {
      id: str,
      number: { type: "integer" },
      status: str,
      shop: obj({ id: str, name: str, address: str, phone: str, lat: numNull, lng: numNull }),
      productName: str,
      unitLabel: str,
      qty: numT,
      reason: str,
      comment: strNull,
      photos: arr(str),
      orderNumber: { type: "integer" },
      withOrderId: { ...strNull, description: "Замену везут вместе с этим заказом" },
      withOrderNumber: { type: ["integer", "null"] },
      assignedAt: dateTimeNull,
    },
    "Задание на замену: привезти новый товар, забрать старый",
  ),
  CourierDay: obj({
    serverTime: dateTime,
    supplier: obj({ id: str, name: str, phone: str }),
    today: arr(ref("Delivery"), "Доставки на сегодня в порядке объезда; те, что уже в пути, — первыми"),
    manualOrder: { ...bool, description: "Порядок расставлен вручную (PUT /courier/route)" },
    routeUrl: { ...strNull, description: "Ссылка на маршрут в Яндекс Картах" },
    later: arr(ref("Delivery"), "Назначенные на следующие дни"),
    replacements: arr(ref("CourierReplacement")),
    cash: obj({ handsOver: bool, onHand: numT, today: numT, todayOrders: { type: "integer" } }),
  }),
};

const courierDay = ok(ref("CourierDay"));
const courierPaths = {
  "/courier/deliveries": {
    get: {
      summary: "Доставщик: всё на день одним ответом",
      description:
        "Маршрут с позициями заказов, предстоящие доставки, замены и касса. Приложение сохраняет ответ и работает в дороге без связи; " +
        "при появлении связи запрашивает его заново. Доступно доставщику, а также владельцу или администратору поставщика, который развозит сам (иначе 403 not_courier).",
      security: auth,
      responses: { 200: courierDay, ...errors(401, 403) },
    },
  },
  "/courier/deliveries/{id}": {
    get: { summary: "Доставщик: одна доставка", security: auth, parameters: [pathParam("id")], responses: { 200: ok(obj({ delivery: ref("Delivery") })), ...errors(401, 403, 404) } },
  },
  "/courier/deliveries/{id}/start": {
    post: {
      summary: "Доставщик: «Выехал»",
      description: "Заказ переходит в «В пути», магазин получает уведомление. Повторять безопасно: если заказ уже в пути, вернётся already = true.",
      security: auth,
      parameters: [pathParam("id")],
      responses: { 200: ok(obj({ already: bool, delivery: ref("Delivery") })), ...errors(401, 403, 422) },
    },
  },
  "/courier/deliveries/{id}/confirm": {
    post: {
      summary: "Доставщик: приёмка — количества, деньги и QR магазина",
      description:
        "QR одноразовый, поэтому запрос можно сохранить без связи и отправлять повторно: повтор уже проведённой приёмки с тем же QR " +
        "ничего не меняет и возвращает already = true. 422 rejected — код не подходит, оплата меньше суммы без разрешения на долг, " +
        "магазин запросил отмену.",
      security: auth,
      parameters: [pathParam("id")],
      requestBody: body({
        type: "object",
        required: ["items", "received", "qr"],
        properties: {
          items: arr(obj({ id: str, delivered: numT, accepted: numT }), "Каждая позиция заказа: сколько привезли и сколько магазин принял"),
          received: { ...numT, description: "Сколько денег получено" },
          method: { ...money, default: "CASH" },
          qr: { ...str, description: "Содержимое QR магазина или код под ним" },
        },
      }),
      responses: {
        200: ok(obj({ already: bool, status: str, total: numT, orderDebt: { ...numT, description: "Долг по этому заказу" }, delivery: ref("Delivery") })),
        ...errors(400, 401, 403, 422),
      },
    },
  },
  "/courier/deliveries/{id}/problem": {
    post: {
      summary: "Доставщик: проблема при доставке или «не доставлен»",
      description:
        "kind = problem — сообщить поставщику и ждать его решения; kind = not_delivered — заказ не доставлен, товар возвращается на склад. " +
        "JSON или multipart/form-data с фото (поле photos, до 3 файлов). При reason = OTHER обязателен note.",
      security: auth,
      parameters: [pathParam("id"), idempotencyHeader(false)],
      requestBody: multipart(
        {
          kind: { type: "string", enum: ["problem", "not_delivered"], default: "problem" },
          reason: { type: "string", enum: ["CLOSED", "NO_MONEY", "REFUSED", "ADDRESS", "OTHER"] },
          note: str,
        },
        ["reason"],
      ),
      responses: { 200: ok(obj({ delivery: ref("Delivery") })), ...errors(400, 401, 403, 404, 409, 422) },
    },
  },
  "/courier/schedule": {
    get: {
      summary: "Доставщик: моё расписание",
      description: "По дням недели (1 — пн … 7 — вс) — районы, куда доставщик выезжает; unscheduled — закреплённые районы без дней.",
      security: auth,
      responses: {
        200: ok(
          obj({
            days: arr(obj({ weekday: int, places: arr(obj({ territoryId: str, name: str, label: str, weekdays: arr(int) })) })),
            unscheduled: arr(obj({ territoryId: str, name: str, label: str, weekdays: arr(int) })),
          }),
        ),
        ...errors(401, 403),
      },
    },
  },
  "/courier/route": {
    put: {
      summary: "Доставщик: свой порядок объезда",
      description: "Только заказы «Назначен доставщику» из сегодняшнего маршрута; не названные идут следом по расстоянию.",
      security: auth,
      requestBody: body({ type: "object", required: ["orderIds"], properties: { orderIds: arr(str) } }),
      responses: { 200: courierDay, ...errors(400, 401, 403, 422) },
    },
    delete: { summary: "Доставщик: вернуть порядок по расстоянию", security: auth, responses: { 200: courierDay, ...errors(401, 403) } },
  },
  "/courier/history": {
    get: {
      summary: "Доставщик: завершённые доставки",
      security: auth,
      parameters: [queryParam("cursor", "nextCursor из прошлой страницы"), queryParam("limit", "По умолчанию 30, не больше 100", { type: "integer" })],
      responses: {
        200: ok(
          obj({
            deliveries: arr(obj({ id: str, number: { type: "integer" }, status: str, statusText: str, shopName: str, deliveryAddress: str, total: numT, receivedAmount: numNull, receivedMethod: strNull, completedAt: dateTimeNull, updatedAt: dateTime })),
            nextCursor: strNull,
          }),
        ),
        ...errors(401, 403),
      },
    },
  },
  "/courier/cash": {
    get: {
      summary: "Доставщик: касса",
      security: auth,
      responses: {
        200: ok(
          obj({
            handsOver: { ...bool, description: "false — владелец развозит сам, сдавать наличные некому" },
            onHand: { ...numT, description: "Наличные на руках: получено минус сдано поставщику" },
            today: numT,
            todayOrders: { type: "integer" },
            orders: arr(obj({ id: str, number: { type: "integer" }, shopName: str, amount: numT, completedAt: dateTimeNull }), "Наличные заказы после последней сдачи"),
            handovers: arr(obj({ id: str, amount: numT, onHand: numT, diff: numT, comment: strNull, at: dateTime }), "Последние сдачи кассы"),
          }),
        ),
        ...errors(401, 403),
      },
    },
  },
  "/courier/replacements": {
    get: { summary: "Доставщик: задания на замену товара", security: auth, responses: { 200: ok(obj({ replacements: arr(ref("CourierReplacement")) })), ...errors(401, 403) } },
  },
  "/courier/replacements/{id}/complete": {
    post: {
      summary: "Доставщик: замена выполнена",
      description: "Новый товар передан, старый забран. JSON или multipart/form-data с фото забранного товара (поле photos, до 4 файлов).",
      security: auth,
      parameters: [pathParam("id"), idempotencyHeader(false)],
      requestBody: multipart({ comment: str }),
      responses: { 200: ok(obj({ ok: bool, replacements: arr(ref("CourierReplacement")) })), ...errors(400, 401, 403, 404, 409, 422) },
    },
  },
};

const supplierCan = obj(
  { accept: bool, reject: bool, assemble: bool, ready: bool, cancel: bool, assignCourier: bool, editForced: bool, decideCancelRequest: bool, resolveProblem: bool, skipAssembly: bool },
  "Какие действия доступны сейчас",
);
const supplierOrderBase = {
  id: str,
  number: { type: "integer" },
  status: str,
  statusText: str,
  closed: bool,
  shop: obj({ id: str, name: str, status: str, address: str, phone: str }),
  courier: { type: ["object", "null"], properties: { id: str, name: str, phone: str } },
  total: numT,
  itemsCount: { type: "integer" },
  paymentMethod: money,
  comment: { ...strNull, description: "Комментарий магазина к заказу" },
  deliveryDate: dayNull,
  placedAt: dateTimeNull,
  updatedAt: dateTime,
  can: supplierCan,
};
const supplierSchemas = {
  SupplierCourier: obj({ id: str, name: str, phone: str, role: { type: "string", enum: ["COURIER", "OWNER", "ADMIN"] }, activeOrders: { type: "integer" }, me: bool }, "Кто может везти заказы"),
  SupplierOrderSummary: obj({
    ...supplierOrderBase,
    shopDebt: { type: ["object", "null"], description: "Долг магазина этому поставщику", properties: { balance: numT, overdueAmount: numT, overdueDays: { type: "integer" } } },
    overLimit: { ...numT, description: "Заказ выше кредита магазина: столько нужно получить при доставке (0 — всё в порядке)" },
  }),
  SupplierOrder: obj({
    ...supplierOrderBase,
    commissionRate: { ...numNull, description: "Комиссия платформы, % (ставка на момент оформления); null — не начислялась" },
    deliveryAddress: str,
    deliveryLat: numNull,
    deliveryLng: numNull,
    contactName: str,
    contactPhone: str,
    suggestedCourierId: { ...strNull, description: "Доставщик, закреплённый за районом магазина" },
    acceptedAt: dateTimeNull,
    assignedAt: dateTimeNull,
    inTransitAt: dateTimeNull,
    deliveredAt: dateTimeNull,
    completedAt: dateTimeNull,
    cancelledAt: dateTimeNull,
    cancelledBy: strNull,
    cancelReason: strNull,
    cancelRequestedAt: dateTimeNull,
    cancelRequestReason: strNull,
    problemReason: strNull,
    problemNote: strNull,
    problemPhotos: arr(str),
    items: arr(obj({ id: str, unitId: str, kind: { type: "string", enum: ["REGULAR", "FORCED", "BONUS"] }, name: str, unitLabel: str, price: numT, qty: numT, lineTotal: numT, deliveredQty: numNull, acceptedQty: numNull, promotion: strNull })),
    payment: obj({ balance: numT, creditAllowed: bool, creditLimit: numNull, required: { ...numNull, description: "Сколько нужно получить при доставке" }, overLimit: numT, overdueAmount: numT, overdueDays: { type: "integer" } }),
    receipt: { type: ["object", "null"], description: "Итог приёмки и оплаты" },
    events: arr(obj({ id: str, type: str, text: str, comment: strNull, actor: str, userName: strNull, at: dateTime }), "История заказа, новые сверху"),
  }),
};
const supplierOrder = ok(obj({ order: ref("SupplierOrder") }));
const supplierPaths = {
  "/supplier/orders": {
    get: {
      summary: "Поставщик: заказы",
      description: "Доступно владельцу и администратору активного поставщика (иначе 403 not_supplier, supplier_inactive). couriers приходят с первой страницей.",
      security: auth,
      parameters: [
        queryParam("filter", "active (по умолчанию), closed, all или статус заказа, например PLACED"),
        queryParam("q", "Номер заказа или название магазина"),
        sinceParam,
        queryParam("cursor", "nextCursor из прошлой страницы"),
        queryParam("limit", "По умолчанию 30, не больше 100", { type: "integer" }),
      ],
      responses: {
        200: ok(obj({ serverTime: dateTime, counts: obj({ placed: { type: "integer" }, active: { type: "integer" } }), orders: arr(ref("SupplierOrderSummary")), nextCursor: strNull, couriers: arr(ref("SupplierCourier")) })),
        ...errors(400, 401, 403),
      },
    },
  },
  "/supplier/orders/{id}": {
    get: { summary: "Поставщик: заказ целиком", security: auth, parameters: [pathParam("id")], responses: { 200: supplierOrder, ...errors(401, 403, 404) } },
  },
  "/supplier/orders/{id}/status": {
    post: {
      summary: "Поставщик: принять, собрать, готов, отклонить, отменить",
      description: "Повторять безопасно: если заказ уже в нужном статусе, вернётся already = true. ready из «Принят» проходит сборку тем же шагом. Для reject и cancel обязателен reason.",
      security: auth,
      parameters: [pathParam("id")],
      requestBody: body({ type: "object", required: ["action"], properties: { action: { type: "string", enum: ["accept", "assemble", "ready", "reject", "cancel"] }, reason: str } }),
      responses: { 200: ok(obj({ already: bool, order: ref("SupplierOrder") })), ...errors(400, 401, 403, 404, 422) },
    },
  },
  "/supplier/orders/{id}/courier": {
    put: {
      summary: "Поставщик: назначить, сменить или снять доставщика",
      description: "courierId = null снимает доставщика. makeReady = true сначала доводит принятый заказ до «Готов» («Готов и назначить»). Повторять безопасно.",
      security: auth,
      parameters: [pathParam("id")],
      requestBody: body({ type: "object", required: ["courierId"], properties: { courierId: strNull, makeReady: { ...bool, default: false } } }),
      responses: { 200: supplierOrder, ...errors(400, 401, 403, 404, 422) },
    },
  },
  "/supplier/orders/{id}/cancel-request": {
    post: {
      summary: "Поставщик: решение по запросу отмены от магазина",
      security: auth,
      parameters: [pathParam("id"), idempotencyHeader(false)],
      requestBody: body({ type: "object", required: ["approve"], properties: { approve: bool, comment: str } }),
      responses: { 200: supplierOrder, ...errors(400, 401, 403, 404, 409, 422) },
    },
  },
  "/supplier/orders/{id}/problem": {
    post: {
      summary: "Поставщик: решение по проблеме доставки",
      description: "continue — доставщик везёт дальше; back_to_ready — вернуть на склад и назначить заново; cancel — отменить заказ (нужен comment).",
      security: auth,
      parameters: [pathParam("id"), idempotencyHeader(false)],
      requestBody: body({ type: "object", required: ["resolution"], properties: { resolution: { type: "string", enum: ["continue", "back_to_ready", "cancel"] }, comment: str } }),
      responses: { 200: supplierOrder, ...errors(400, 401, 403, 404, 409, 422) },
    },
  },
  "/supplier/orders/{id}/items": {
    post: {
      summary: "Поставщик: добавить в заказ свою позицию",
      description: "Обязательная продажа: товар резервируется, позиция ждёт согласия магазина. Когда всё добавлено — POST /supplier/orders/{id}/forced-request. Доступно до передачи доставщику и пока запрос не у магазина.",
      security: auth,
      parameters: [pathParam("id"), idempotencyHeader(true)],
      requestBody: body({ type: "object", required: ["unitId", "qty"], properties: { unitId: str, qty: numT } }),
      responses: { 201: supplierOrder, ...errors(400, 401, 403, 404, 409, 422) },
    },
  },
  "/supplier/orders/{id}/forced-request": {
    post: {
      summary: "Поставщик: отправить магазину запрос на обязательную продажу",
      description: "Добавленные позиции уходят магазину на согласие (forcedState draft → pending). Пока магазин не ответит, заказ не принимается, не собирается и не назначается доставщику; отказ магазина отменяет заказ.",
      security: auth,
      parameters: [pathParam("id"), idempotencyHeader(false)],
      responses: { 200: supplierOrder, ...errors(401, 403, 404, 409, 422) },
    },
    delete: {
      summary: "Поставщик: отозвать запрос на обязательную продажу",
      description: "Пока магазин не ответил. После этого позиции снова можно менять.",
      security: auth,
      parameters: [pathParam("id"), idempotencyHeader(false)],
      responses: { 200: supplierOrder, ...errors(401, 403, 404, 409, 422) },
    },
  },
  "/supplier/orders/{id}/items/{itemId}": {
    delete: { summary: "Поставщик: убрать свою позицию из заказа", security: auth, parameters: [pathParam("id"), pathParam("itemId")], responses: { 200: supplierOrder, ...errors(401, 403, 404, 422) } },
  },
  "/supplier/orders/bulk": {
    post: {
      summary: "Поставщик: одно действие для нескольких заказов",
      description: "Каждый заказ обрабатывается отдельно. Повторять безопасно.",
      security: auth,
      requestBody: body({ type: "object", required: ["op", "ids"], properties: { op: { type: "string", enum: ["accept", "ready", "assign"] }, ids: arr(str), courierId: { ...str, description: "Обязателен для assign" } } }),
      responses: {
        200: ok(obj({ done: { type: "integer" }, failed: { type: "integer" }, results: arr(obj({ id: str, number: { type: "integer" }, ok: bool, status: str, error: str })) })),
        ...errors(400, 401, 403),
      },
    },
  },
  "/supplier/couriers": {
    get: { summary: "Поставщик: кто может везти заказы", security: auth, responses: { 200: ok(obj({ couriers: arr(ref("SupplierCourier")) })), ...errors(401, 403) } },
  },
};

const unitKind = { type: "string", enum: ["PIECE", "BOX", "BLOCK", "KG", "PACK", "LITER", "OTHER"] };
const supplierProduct = ok(obj({ product: ref("SupplierProduct") }));
const unitInputProps = { kind: unitKind, customName: { ...str, description: "Название для единицы OTHER" }, price: numNull, qty: { ...numT, description: "Начальный остаток" } };
const productInputProps = {
  name: str,
  description: strNull,
  brand: strNull,
  categoryId: strNull,
  weightKg: numNull,
  attributes: arr(obj({ name: str, value: str })),
  isAvailable: bool,
  allowReplacement: bool,
};
const productBody = (properties: object, required: string[] = []) => ({
  required: true,
  content: {
    "application/json": { schema: { type: "object", required, properties } },
    "multipart/form-data": {
      schema: { type: "object", properties: { data: { ...str, description: "JSON с теми же полями" }, photos: arr({ type: "string", format: "binary" }, "Фото JPG/PNG/WEBP, каждое до 1 МБ, всего у товара до 8") } },
    },
  },
});
const supplierCatalogSchemas = {
  SupplierUnit: obj({
    id: str,
    kind: unitKind,
    customName: str,
    label: str,
    price: { ...numNull, description: "null — цены нет, в этой единице товар не заказать" },
    isActive: bool,
    physical: { ...numT, description: "Всего на складе" },
    reserved: { ...numT, description: "В резерве под заказы" },
    available: numT,
    minOrderQty: numT,
    lowStockThreshold: numNull,
    low: { ...bool, description: "Доступный остаток не выше порога" },
    fraction: bool,
    baseUnitId: { ...strNull, description: "«коробка = N шт.»: остаток ведётся в этой базовой единице" },
    baseQty: numNull,
    updatedAt: dateTime,
  }),
  SupplierProduct: obj({
    id: str,
    categoryId: strNull,
    name: str,
    brand: strNull,
    description: strNull,
    sku: { ...strNull, description: "Артикул, присваивается автоматически" },
    weightKg: numNull,
    attributes: arr(obj({ name: str, value: str })),
    photos: arr(str, "Пути от корня сайта (/files/…)"),
    isAvailable: { ...bool, description: "false — временно снят с продажи" },
    allowReplacement: bool,
    archived: bool,
    createdAt: dateTime,
    updatedAt: dateTime,
    units: arr(ref("SupplierUnit")),
  }),
  SupplierCategory: obj({ id: str, name: str, archived: bool, products: { type: "integer" } }),
};
const supplierCategories = arr(ref("SupplierCategory"));
const supplierCatalogPaths = {
  "/supplier/products": {
    get: {
      summary: "Поставщик: товары с ценами и остатками",
      description:
        "Первая загрузка: страницами по cursor, сохраните serverTime первого ответа. Обновление: since=serverTime — только товары, у которых " +
        "менялись описание, цена или остаток; ушедшие в архив приходят с archived = true. categories приходят с первой страницей.",
      security: auth,
      parameters: [
        sinceParam,
        queryParam("cursor", "nextCursor из прошлой страницы"),
        queryParam("limit", "По умолчанию 200, не больше 500", { type: "integer" }),
        queryParam("q", "Поиск по названию, бренду, артикулу (без since)"),
        queryParam("categoryId", "Только эта категория"),
        queryParam("archived", "1 — показать архивные вместо действующих"),
      ],
      responses: { 200: ok(obj({ serverTime: dateTime, products: arr(ref("SupplierProduct")), nextCursor: strNull, categories: supplierCategories })), ...errors(400, 401, 403) },
    },
    post: {
      summary: "Поставщик: новый товар",
      description: "JSON или multipart/form-data: поле data — JSON с полями товара, photos — файлы.",
      security: auth,
      parameters: [idempotencyHeader(true)],
      requestBody: productBody({ ...productInputProps, units: arr(obj(unitInputProps), "Хотя бы одна единица продажи") }, ["name", "units"]),
      responses: { 201: supplierProduct, ...errors(400, 401, 403, 409) },
    },
  },
  "/supplier/products/{id}": {
    get: { summary: "Поставщик: один товар", security: auth, parameters: [pathParam("id")], responses: { 200: supplierProduct, ...errors(401, 403, 404) } },
    put: {
      summary: "Поставщик: изменить товар",
      description: "Передаются только меняемые поля. archived = true убирает товар из каталога без потери истории. Новые фото (multipart) добавляются к имеющимся.",
      security: auth,
      parameters: [pathParam("id")],
      requestBody: productBody({ ...productInputProps, archived: bool, removePhotos: arr(str, "Пути фото, которые нужно убрать") }),
      responses: { 200: supplierProduct, ...errors(400, 401, 403, 404) },
    },
  },
  "/supplier/products/{id}/units": {
    post: {
      summary: "Поставщик: добавить единицу продажи",
      security: auth,
      parameters: [pathParam("id"), idempotencyHeader(true)],
      requestBody: body({ type: "object", required: ["kind"], properties: unitInputProps }),
      responses: { 201: supplierProduct, ...errors(400, 401, 403, 404, 409, 422) },
    },
  },
  "/supplier/units/{id}": {
    put: {
      summary: "Поставщик: цена, продажа, минимум в заказе, порог «мало на складе»",
      description: "Передаются только меняемые поля, каждое задаёт итоговое значение. Снижение цены на 30% и больше уходит на проверку администратору платформы (priceReview = true).",
      security: auth,
      parameters: [pathParam("id")],
      requestBody: body({ type: "object", properties: { price: numNull, isActive: bool, minOrderQty: numT, lowStockThreshold: numNull } }),
      responses: { 200: ok(obj({ priceReview: bool, product: ref("SupplierProduct") })), ...errors(400, 401, 403, 404) },
    },
  },
  "/supplier/units/{id}/stock": {
    post: {
      summary: "Поставщик: приход, списание, корректировка остатка",
      description: "INCOME и WRITE_OFF — qty больше нуля; ADJUSTMENT — qty со знаком. Для списания и корректировки обязателен reason. 422 rejected — недостаточно свободного остатка.",
      security: auth,
      parameters: [pathParam("id"), idempotencyHeader(true)],
      requestBody: body({ type: "object", required: ["type", "qty"], properties: { type: { type: "string", enum: ["INCOME", "WRITE_OFF", "ADJUSTMENT"] }, qty: numT, reason: str } }),
      responses: { 200: supplierProduct, ...errors(400, 401, 403, 404, 409, 422) },
    },
  },
  "/supplier/units/{id}/movements": {
    get: {
      summary: "Поставщик: журнал остатка",
      security: auth,
      parameters: [pathParam("id"), queryParam("cursor", "nextCursor из прошлой страницы"), queryParam("limit", "По умолчанию 50, не больше 200", { type: "integer" })],
      responses: {
        200: ok(obj({ movements: arr(obj({ id: str, type: str, typeText: str, physicalDelta: numT, reservedDelta: numT, physicalAfter: numT, reservedAfter: numT, reason: strNull, userName: strNull, at: dateTime })), nextCursor: strNull })),
        ...errors(401, 403, 404),
      },
    },
  },
  "/supplier/categories": {
    get: { summary: "Поставщик: категории", security: auth, responses: { 200: ok(obj({ categories: supplierCategories })), ...errors(401, 403) } },
    post: {
      summary: "Поставщик: новая категория",
      description: "Название уникально: повтор запроса вернёт уже созданную (created = false).",
      security: auth,
      requestBody: body({ type: "object", required: ["name"], properties: { name: str } }),
      responses: { 201: ok(obj({ id: str, created: bool, categories: supplierCategories })), 200: ok(obj({ id: str, created: bool, categories: supplierCategories }), "Такая категория уже была"), ...errors(400, 401, 403) },
    },
  },
  "/supplier/categories/{id}": {
    put: {
      summary: "Поставщик: переименовать категорию, в архив или вернуть",
      security: auth,
      parameters: [pathParam("id")],
      requestBody: body({ type: "object", properties: { name: str, archived: bool } }),
      responses: { 200: ok(obj({ categories: supplierCategories })), ...errors(400, 401, 403, 404) },
    },
  },
};

export const openapi = {
  openapi: "3.1.0",
  info: {
    title: "OptoLink mobile API",
    version: "1.9.0",
    description:
      "API для мобильного приложения OptoLink. Все ответы — JSON. Ошибка: { error: { code, message, fields? } }, " +
      "code — постоянный машинный код, message — текст для человека на языке запроса (?lang=ru|uz или Accept-Language). " +
      "Авторизация: заголовок Authorization: Bearer <token>, токен выдают /auth/login и /auth/code/verify. " +
      "Токен действует 30 дней и продлевается сам при использовании. " +
      "Деньги и количества — числа (сум; количество до 3 знаков), даты — ISO 8601 в UTC, фото — пути от корня сайта.",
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
              telegramNotify: { type: "boolean", description: "Уведомления о заказах и оплатах в чат Telegram-бота" },
              telegramAppLinked: { type: "boolean", description: "Подключён бот программы (уведомления и OptoLink в Telegram), см. /me/telegram-app" },
              createdAt: { type: "string", format: "date-time", description: "Дата регистрации" },
            },
          },
          unreadNotifications: { type: "integer", description: "Непрочитанные уведомления — число на колокольчике" },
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
                territory: { type: "object", description: "Район или город магазина", properties: { id: { type: "string" }, name: { type: "string" } } },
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
                logo: { type: ["string", "null"], description: "Логотип (/files/…)" },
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
      ...shopSchemas,
      ...courierSchemas,
      ...supplierSchemas,
      ...supplierCatalogSchemas,
      ...moreSchemas,
      ...officeSchemas,
      ...supplierMoreSchemas,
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
          "SMS: код придёт сообщением. Ответ одинаковый для любого номера. reset: true — код для «Забыли пароль?» (другой текст SMS). " +
          "503 send_failed: SMS не ушло — предложите получить код в Telegram, если он включён.",
        requestBody: body({
          type: "object",
          required: ["phone"],
          properties: { phone, channel: { type: "string", enum: ["TELEGRAM", "SMS"], default: "TELEGRAM" }, reset: { type: "boolean", default: false } },
        }),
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
    ...shopPaths,
    ...courierPaths,
    ...supplierPaths,
    ...supplierCatalogPaths,
    ...morePaths,
    ...registerPaths,
    ...officePaths,
    ...supplierMorePaths,
    "/openapi.json": { get: { summary: "Это описание", responses: { 200: ok({ type: "object" }) } } },
  },
} as const;
