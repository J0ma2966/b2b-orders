// Описание остальных разделов кабинета поставщика (магазины и долги, касса, акции, команда,
// отчёты) и накладных. Подключается в openapi.ts; лежит отдельно, чтобы тот файл не разрастался.

const error = { $ref: "#/components/schemas/Error" };
const ERROR_TEXT: Record<number, string> = {
  400: "Неверные данные (validation_error, idempotency_key_required)",
  401: "Нет входа или токен недействителен",
  403: "Нет доступа (not_supplier, not_shop, supplier_inactive)",
  404: "Не найдено",
  409: "request_in_progress — запрос с этим ключом ещё выполняется",
  422: "rejected — отказ бизнес-логики, message можно показать человеку",
};
const errors = (...codes: number[]) =>
  Object.fromEntries(codes.map((c) => [String(c), { description: ERROR_TEXT[c], content: { "application/json": { schema: error } } }]));
const body = (schema: object) => ({ required: true, content: { "application/json": { schema } } });
const ok = (schema: object, description = "OK") => ({ description, content: { "application/json": { schema } } });
const auth = [{ bearer: [] }];

const str = { type: "string" };
const strNull = { type: ["string", "null"] };
const numT = { type: "number" };
const numNull = { type: ["number", "null"] };
const int = { type: "integer" };
const bool = { type: "boolean" };
const dateTime = { type: "string", format: "date-time" };
const dateTimeNull = { type: ["string", "null"], format: "date-time" };
const day = { type: "string", format: "date", example: "2026-12-05" };
const obj = (properties: object, description?: string) => ({ type: "object", ...(description && { description }), properties });
const arr = (items: object, description?: string) => ({ type: "array", ...(description && { description }), items });
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const pathParam = (name: string) => ({ name, in: "path", required: true, schema: str });
const queryParam = (name: string, description: string, schema: object = str) => ({ name, in: "query", description, schema });
const idempotencyKey = {
  name: "Idempotency-Key",
  in: "header",
  required: true,
  description: "Случайный ключ действия (UUID). Повтор запроса с тем же ключом возвращает первый ответ и не выполняет действие второй раз.",
  schema: str,
};

const tone = { type: "string", enum: ["overdue", "due", "prepay", "none"], description: "overdue — долг просрочен, due — долг в срок, prepay — переплата, none — долга нет" };
const toneSum = obj({ amount: numT, shops: int });
const group = arr(obj({ key: str, amount: numT, qty: numT, count: int }));

export const officeSchemas = {
  SupplierShopRow: obj({
    id: str,
    name: str,
    status: str,
    address: str,
    phone: str,
    contactName: strNull,
    lat: numNull,
    lng: numNull,
    completedOrders: int,
    balance: { ...numT, description: "Больше нуля — долг магазина, меньше нуля — переплата" },
    tone,
    overdueAmount: numT,
    overdueDays: int,
    dueDate: dateTimeNull,
    creditAllowed: bool,
    creditLimit: { ...numNull, description: "null — без лимита" },
    paymentTermDays: { ...numNull, description: "null — без срока" },
  }),
  SupplierShop: obj({
    id: str,
    name: str,
    status: str,
    address: str,
    phone: str,
    phone2: strNull,
    contactName: strNull,
    inn: strNull,
    lat: numNull,
    lng: numNull,
    account: obj({ balance: numT, creditAllowed: bool, creditLimit: numNull, paymentTermDays: numNull, dueDate: dateTimeNull, overdueAmount: numT, overdueDays: int }),
    entries: arr(
      obj({
        id: str,
        type: { type: "string", enum: ["ORDER_CHARGE", "ORDER_PAYMENT", "DEBT_PAYMENT", "CORRECTION"], description: "Заказ, оплата заказа, погашение долга, корректировка" },
        amount: { ...numT, description: "Со знаком: плюс увеличивает долг" },
        balanceAfter: numT,
        paymentMethod: strNull,
        comment: strNull,
        orderId: strNull,
        orderNumber: { type: ["integer", "null"] },
        userName: strNull,
        occurredAt: dateTime,
      }),
      "Операции по долгу, новые сверху",
    ),
    orders: arr(obj({ id: str, number: int, status: str, statusText: str, total: numT, orderDebt: numNull, placedAt: dateTimeNull, completedAt: dateTimeNull }), "Последние 30 заказов"),
  }),
  SupplierCash: obj({
    totalOnHand: { ...numT, description: "Наличные у всех доставщиков" },
    couriers: arr(
      obj({
        courierId: str,
        name: str,
        phone: str,
        isActive: bool,
        onHand: { ...numT, description: "Получено при доставке минус принятое поставщиком" },
        today: numT,
        todayOrders: int,
        handovers: arr(obj({ id: str, amount: numT, onHand: numT, diff: { ...numT, description: "На руках минус принято" }, comment: strNull, at: dateTime }), "Последние 5 сдач"),
      }),
    ),
  }),
  SupplierPromotion: obj({
    id: str,
    name: str,
    triggerUnitId: str,
    triggerName: str,
    triggerUnitLabel: str,
    triggerQty: numT,
    giftUnitId: str,
    giftName: str,
    giftUnitLabel: str,
    giftQty: numT,
    repeatable: { ...bool, description: "true — подарок за каждые triggerQty, false — один раз на заказ" },
    startsAt: dateTime,
    endsAt: dateTime,
    isActive: bool,
    running: { ...bool, description: "Действует прямо сейчас" },
  }),
  SupplierTeamMember: obj({
    id: str,
    userId: str,
    name: str,
    phone: str,
    role: { type: "string", enum: ["OWNER", "ADMIN", "COURIER"] },
    isActive: bool,
    delivers: { ...bool, description: "Владелец или администратор развозит заказы сам" },
    me: bool,
    can: obj({ manage: bool, setDelivers: bool }, "Что вошедший может сделать с этим сотрудником"),
  }),
  SupplierReport: obj({
    period: { type: "string", enum: ["day", "week", "month", "quarter", "year", "custom"] },
    from: dateTime,
    to: { ...dateTime, description: "Конец периода не включается" },
    sales: obj({ turnover: numT, orders: int, placed: int, byProduct: group, byCategory: group, byShop: group }),
    finance: obj({ ordersSum: numT, paid: numT, debtFormed: numT, repaid: numT, corrections: numT, currentDebt: numT, commission: numT, debtors: arr(obj({ shop: str, balance: numT })) }),
    products: obj({ top: group, least: group, bonus: group, forced: group }),
    logistics: obj({ deliveries: int, completed: int, partial: int, notDelivered: int, cancelled: int, couriers: arr(obj({ name: str, delivered: int, partial: int, notDelivered: int, collected: numT })) }),
    replacements: obj({ count: int, byReason: group, byProduct: group, byShop: group, byStatus: group }),
  }),
  Invoice: obj(
    {
      orderId: str,
      number: int,
      date: dateTimeNull,
      status: str,
      supplier: obj({ name: str, displayName: str, inn: strNull, address: strNull, phone: strNull }),
      recipient: obj({ name: str, inn: strNull, address: strNull, phone: strNull, contactName: strNull }),
      lines: arr(
        obj({
          n: int,
          name: str,
          kind: { type: "string", enum: ["REGULAR", "BONUS", "FORCED"] },
          kindText: strNull,
          unitLabel: str,
          ordered: numT,
          delivered: numT,
          accepted: numT,
          notAccepted: numT,
          price: numT,
          sum: { ...numT, description: "По принятому количеству; у подарка 0" },
        }),
      ),
      total: numT,
      payment: obj({ receivedAmount: numNull, receivedMethod: strNull, orderDebt: numNull, correctionTotal: numT, paidToDebt: { ...numT, description: "Для чека: ушло в погашение старого долга" }, overpaid: { ...numT, description: "Для чека: переплата" } }),
      shopBalance: { ...numT, description: "Для чека: общий долг магазина перед поставщиком сейчас (>0 долг, <0 переплата)" },
      qrUsedAt: { ...dateTimeNull, description: "Когда магазин подтвердил получение по QR-коду" },
      handedBy: strNull,
      acceptedBy: strNull,
      updatedAt: dateTime,
    },
    "Накладная по полученному заказу: фактически переданное и принятое. Она же чек (receipt на сайте): поля paidToDebt, overpaid, shopBalance, qrUsedAt",
  ),
};

const shop = ok(obj({ shop: ref("SupplierShop") }));
const promotions = arr(ref("SupplierPromotion"));
const team = arr(ref("SupplierTeamMember"));
const invoice = (who: string) => ({
  get: {
    summary: `${who}: накладная по заказу`,
    description:
      "Доступна после получения заказа (статусы «получен» и «получен частично»), до этого 422 rejected. Накладная полученного заказа меняется редко: " +
      "приложение сохраняет её на телефоне и показывает без связи, а обновляет, когда у заказа изменился updatedAt.",
    security: auth,
    parameters: [pathParam("id")],
    responses: { 200: ok(obj({ invoice: ref("Invoice") })), ...errors(401, 403, 404, 422) },
  },
});

export const officePaths = {
  "/supplier/shops": {
    get: {
      summary: "Поставщик: магазины и их долги",
      description: "Сначала просроченные долги, затем долги в срок, переплаты и магазины без долга. summary — итоги по всем магазинам.",
      security: auth,
      parameters: [queryParam("q", "Поиск по названию"), queryParam("filter", "debt — все должники; credit — кому разрешён долг; overdue, due, prepay, none — по состоянию")],
      responses: { 200: ok(obj({ serverTime: dateTime, summary: obj({ overdue: toneSum, due: toneSum, prepay: toneSum, none: toneSum, owed: { ...numT, description: "Всего должны" } }), shops: arr(ref("SupplierShopRow")) })), ...errors(401, 403) },
    },
  },
  "/supplier/shops/{id}": {
    get: {
      summary: "Поставщик: карточка магазина с долгом и операциями",
      security: auth,
      parameters: [pathParam("id"), queryParam("entries", "Сколько операций вернуть: по умолчанию 100, не больше 500", int)],
      responses: { 200: shop, ...errors(401, 403, 404) },
    },
  },
  "/supplier/shops/{id}/credit": {
    put: {
      summary: "Поставщик: разрешить долг, лимит и срок оплаты",
      description: "Запрос задаёт итоговые значения, его можно повторять.",
      security: auth,
      parameters: [pathParam("id")],
      requestBody: body({ type: "object", required: ["creditAllowed"], properties: { creditAllowed: bool, creditLimit: { ...numNull, description: "null — без лимита" }, paymentTermDays: { type: ["integer", "null"], description: "От 1 до 365; null — без срока" } } }),
      responses: { 200: shop, ...errors(400, 401, 403, 404) },
    },
  },
  "/supplier/shops/{id}/payments": {
    post: {
      summary: "Поставщик: записать погашение долга",
      security: auth,
      parameters: [pathParam("id"), idempotencyKey],
      requestBody: body({ type: "object", required: ["amount"], properties: { amount: numT, method: { type: "string", enum: ["CASH", "CARD", "TRANSFER"], default: "CASH" }, date: { ...day, description: "День оплаты по Ташкенту; по умолчанию сегодня" }, comment: str } }),
      responses: { 201: shop, ...errors(400, 401, 403, 404, 409, 422) },
    },
  },
  "/supplier/shops/{id}/corrections": {
    post: {
      summary: "Поставщик: корректировка долга",
      security: auth,
      parameters: [pathParam("id"), idempotencyKey],
      requestBody: body({ type: "object", required: ["amount", "reason"], properties: { amount: { ...numT, description: "Со знаком: +200 увеличивает долг, -500 уменьшает" }, reason: str, orderId: { ...str, description: "Заказ, к которому относится корректировка" } } }),
      responses: { 201: shop, ...errors(400, 401, 403, 404, 409, 422) },
    },
  },
  "/supplier/cash": {
    get: { summary: "Поставщик: наличные у доставщиков", security: auth, responses: { 200: ok(ref("SupplierCash")), ...errors(401, 403) } },
  },
  "/supplier/cash/handovers": {
    post: {
      summary: "Поставщик: принять наличные у доставщика",
      description: "Расхождение с суммой на руках сохраняется (diff).",
      security: auth,
      parameters: [idempotencyKey],
      requestBody: body({ type: "object", required: ["courierId", "amount"], properties: { courierId: str, amount: numT, comment: str } }),
      responses: { 201: ok({ allOf: [ref("SupplierCash"), obj({ handoverId: str, onHandBefore: numT, diff: numT })] }), ...errors(400, 401, 403, 409, 422) },
    },
  },
  "/supplier/promotions": {
    get: { summary: "Поставщик: акции «купи N, получи подарок»", security: auth, responses: { 200: ok(obj({ promotions })), ...errors(401, 403) } },
    post: {
      summary: "Поставщик: новая акция",
      security: auth,
      parameters: [idempotencyKey],
      requestBody: body({
        type: "object",
        required: ["name", "triggerUnitId", "triggerQty", "giftUnitId", "giftQty", "startsAt", "endsAt"],
        properties: { name: str, triggerUnitId: str, triggerQty: numT, giftUnitId: str, giftQty: numT, repeatable: { ...bool, default: true }, startsAt: { ...day, description: "Первый день по Ташкенту" }, endsAt: { ...day, description: "Последний день, включительно" } },
      }),
      responses: { 201: ok(obj({ id: str, promotions })), ...errors(400, 401, 403, 404, 409) },
    },
  },
  "/supplier/promotions/{id}": {
    put: {
      summary: "Поставщик: включить или остановить акцию",
      security: auth,
      parameters: [pathParam("id")],
      requestBody: body({ type: "object", required: ["isActive"], properties: { isActive: bool } }),
      responses: { 200: ok(obj({ promotions })), ...errors(400, 401, 403, 404) },
    },
  },
  "/supplier/team": {
    get: { summary: "Поставщик: команда", security: auth, responses: { 200: ok(obj({ team })), ...errors(401, 403) } },
    post: {
      summary: "Поставщик: добавить администратора или доставщика",
      description:
        "Новому человеку создаётся временный пароль: он приходит в ответе один раз (tempPassword), его передают сотруднику. Если человек уже есть на платформе, " +
        "tempPassword = null. Idempotency-Key здесь не действует: повтор вернёт ошибку «уже в команде», а потерянный пароль выдаётся заново через reset-password.",
      security: auth,
      requestBody: body({ type: "object", required: ["fullName", "phone", "role"], properties: { fullName: str, phone: { type: "string", example: "+998901234567" }, role: { type: "string", enum: ["ADMIN", "COURIER"] } } }),
      responses: { 201: ok(obj({ memberId: str, tempPassword: strNull, team })), ...errors(400, 401, 403, 422) },
    },
  },
  "/supplier/team/{id}": {
    put: {
      summary: "Поставщик: включить, отключить сотрудника, «развожу сам»",
      description: "Запрос задаёт итог, его можно повторять. Отключённый сразу теряет доступ, его доставки освобождаются.",
      security: auth,
      parameters: [pathParam("id")],
      requestBody: body({ type: "object", properties: { isActive: bool, delivers: bool } }),
      responses: { 200: ok(obj({ team })), ...errors(400, 401, 403, 404, 422) },
    },
  },
  "/supplier/team/{id}/reset-password": {
    post: {
      summary: "Поставщик: новый временный пароль сотруднику",
      description: "Пароль приходит в ответе один раз, все входы сотрудника закрываются. Если ответ потерялся, запрос повторяют и получают новый пароль.",
      security: auth,
      parameters: [pathParam("id")],
      responses: { 200: ok(obj({ tempPassword: str, name: str })), ...errors(401, 403, 404, 422) },
    },
  },
  "/supplier/reports": {
    get: {
      summary: "Поставщик: отчёт за период",
      description: "Продажи, деньги, товары, доставка и замены. Периоды считаются по времени Ташкента. Свой период не длиннее 400 дней.",
      security: auth,
      parameters: [queryParam("period", "По умолчанию month", { type: "string", enum: ["day", "week", "month", "quarter", "year", "custom"] }), queryParam("from", "Для custom: первый день", day), queryParam("to", "Для custom: последний день", day)],
      responses: { 200: ok(ref("SupplierReport")), ...errors(400, 401, 403) },
    },
  },
  "/supplier/orders/{id}/invoice": invoice("Поставщик"),
  "/shop/orders/{id}/invoice": invoice("Магазин"),
};
