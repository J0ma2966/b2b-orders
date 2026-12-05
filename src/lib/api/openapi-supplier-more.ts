// Описание разделов кабинета поставщика «Ещё»: замены, возвращённые товары, комиссия
// платформы, профиль компании, территория доставки, карта, журнал действий.
// Подключается в openapi.ts.

const error = { $ref: "#/components/schemas/Error" };
const ERROR_TEXT: Record<number, string> = {
  400: "Неверные данные (validation_error, idempotency_key_required)",
  401: "Нет входа или токен недействителен",
  403: "Нет доступа (not_supplier, supplier_inactive)",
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
const intNull = { type: ["integer", "null"] };
const bool = { type: "boolean" };
const dateTime = { type: "string", format: "date-time" };
const dateTimeNull = { type: ["string", "null"], format: "date-time" };
const day = { type: "string", format: "date" };
const obj = (properties: object, description?: string) => ({ type: "object", ...(description && { description }), properties });
const arr = (items: object, description?: string) => ({ type: "array", ...(description && { description }), items });
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const pathParam = (name: string) => ({ name, in: "path", required: true, schema: str });
const queryParam = (name: string, description: string, schema: object = str) => ({ name, in: "query", description, schema });
const idempotencyKey = (required: boolean) => ({
  name: "Idempotency-Key",
  in: "header",
  required,
  description: "Случайный ключ действия (UUID). Повтор запроса с тем же ключом возвращает первый ответ и не выполняет действие второй раз.",
  schema: str,
});
const idRef = obj({ id: str, number: int });
const idName = obj({ id: str, name: str });
const counts = { type: "object", additionalProperties: int, description: "Сколько записей в каждом статусе" };
const list = [
  queryParam("since", "serverTime прошлого ответа: только изменившиеся", dateTime),
  queryParam("cursor", "nextCursor прошлой страницы"),
  queryParam("limit", "Сколько на странице, по умолчанию 50, не больше 100", int),
];

const replacementStatus = {
  type: "string",
  enum: ["NEW", "APPROVED", "REJECTED", "ASSIGNED", "DONE", "CREDITED", "CANCELLED"],
  description: "NEW — ждёт решения, APPROVED — согласована, REJECTED — отклонена, ASSIGNED — передана доставщику, DONE — выполнена, CREDITED — зачтена в баланс, CANCELLED — отменена магазином",
};
const returnedStatus = {
  type: "string",
  enum: ["PENDING_CHECK", "CHECKED", "USABLE", "DEFECTIVE", "WRITTEN_OFF", "DISPOSED", "BACK_TO_STOCK"],
  description: "WRITTEN_OFF, DISPOSED, BACK_TO_STOCK — окончательные. BACK_TO_STOCK возвращает товар в остаток",
};
const tone = { type: "string", enum: ["overdue", "due", "prepay", "none"] };

export const supplierMoreSchemas = {
  SupplierReplacement: obj({
    id: str,
    number: int,
    status: replacementStatus,
    statusText: str,
    shopId: str,
    shopName: str,
    shopPhone: str,
    orderId: str,
    orderNumber: int,
    productName: str,
    unitLabel: str,
    qty: numT,
    reason: str,
    reasonText: str,
    comment: strNull,
    photos: arr(str),
    videos: arr(str),
    decisionComment: strNull,
    courier: { ...idName, type: ["object", "null"] },
    newOrder: { ...idRef, type: ["object", "null"], description: "Замену везут вместе с этим заказом" },
    creditedAmount: numNull,
    canDecide: bool,
    canAssign: bool,
    canCredit: bool,
    createdAt: dateTime,
    decidedAt: dateTimeNull,
    assignedAt: dateTimeNull,
    completedAt: dateTimeNull,
    updatedAt: dateTime,
  }),
  SupplierReplacementDetail: {
    allOf: [
      ref("SupplierReplacement"),
      obj({
        availableQty: { ...numT, description: "Свободно на складе: при согласовании столько резервируется" },
        creditAmount: { ...numT, description: "На сколько уменьшится долг магазина при зачёте в баланс" },
        couriers: arr(idName, "Кому можно поручить замену"),
        orders: arr(obj({ id: str, number: int, status: str, statusText: str }), "Незакрытые заказы магазина: замену можно отвезти с ними"),
      }),
    ],
  },
  ReturnedItem: obj({
    id: str,
    status: returnedStatus,
    statusText: str,
    isFinal: bool,
    productName: str,
    productUnitId: str,
    unitLabel: str,
    qty: numT,
    reason: str,
    reasonText: str,
    comment: strNull,
    shopId: str,
    shopName: str,
    orderId: str,
    orderNumber: int,
    replacement: { ...idRef, type: ["object", "null"] },
    courierName: strNull,
    photos: arr(str),
    videos: arr(str),
    createdAt: dateTime,
    updatedAt: dateTime,
  }),
  SupplierProfile: obj({
    id: str,
    status: str,
    inn: { ...str, description: "Меняет только администратор платформы" },
    legalName: str,
    displayName: str,
    legalAddress: str,
    phone: str,
    extraPhones: arr(str),
    email: str,
    website: strNull,
    contactPerson: str,
    description: strNull,
    logo: strNull,
    officeTerritoryId: strNull,
    officeTerritoryLabel: strNull,
    officeAddress: str,
    officeLat: numNull,
    officeLng: numNull,
    terms: obj({
      minOrderTotal: { ...numNull, description: "null — без минимума" },
      orderCutoffHour: { ...intNull, description: "Приём заказов до этого часа; null — можно на сегодня" },
      creditOverLimitBlock: { ...bool, description: "true — не принимать заказы сверх кредитного лимита" },
      skipAssembly: { ...bool, description: "true — принятый заказ сразу готов к доставке" },
    }),
    delivery: obj(
      { memberId: str, selfDelivery: { ...bool, description: "Этот пользователь развозит сам" }, deliverers: { ...int, description: "Сколько людей в команде развозят" } },
      "Включить «развожу сам»: PUT /supplier/team/{memberId} { delivers: true }",
    ),
    updatedAt: dateTime,
  }),
  SupplierTerritory: obj({
    shopsCovered: { ...int, description: "Магазинов на выбранной территории" },
    territories: arr(
      obj({
        territoryId: str,
        name: str,
        label: { ...str, description: "Полное название: регион · город · район" },
        weekdays: arr(int, "1 — понедельник … 7 — воскресенье; пусто — каждый день"),
        courierId: strNull,
        courierName: strNull,
      }),
    ),
    couriers: arr(idName, "Кого можно закрепить за территорией"),
  }),
};

export const supplierMorePaths = {
  "/supplier/replacements": {
    get: {
      summary: "Поставщик: заявки магазинов на замену",
      description: "Новые сверху. counts — сколько заявок в каждом статусе (значок «ждут решения» = counts.NEW).",
      security: auth,
      parameters: [queryParam("status", "Один статус", replacementStatus), queryParam("q", "Товар или магазин"), ...list],
      responses: { 200: ok(obj({ serverTime: dateTime, counts, replacements: arr(ref("SupplierReplacement")), nextCursor: strNull })), ...errors(400, 401, 403) },
    },
  },
  "/supplier/replacements/{id}": {
    get: {
      summary: "Поставщик: карточка заявки на замену",
      security: auth,
      parameters: [pathParam("id")],
      responses: { 200: ok(obj({ replacement: ref("SupplierReplacementDetail") })), ...errors(401, 403, 404) },
    },
  },
  "/supplier/replacements/{id}/decision": {
    post: {
      summary: "Поставщик: согласовать или отклонить замену",
      description: "При согласовании новый товар резервируется на складе (422, если не хватает). При отказе нужна причина в comment.",
      security: auth,
      parameters: [pathParam("id"), idempotencyKey(false)],
      requestBody: body({ type: "object", required: ["approve"], properties: { approve: bool, comment: str } }),
      responses: { 200: ok(obj({ replacement: ref("SupplierReplacementDetail") })), ...errors(400, 401, 403, 404, 409, 422) },
    },
  },
  "/supplier/replacements/{id}/credit": {
    post: {
      summary: "Поставщик: зачесть стоимость в баланс магазина вместо замены",
      description: "Долг магазина уменьшается на creditAmount, резерв снимается. Idempotency-Key обязателен.",
      security: auth,
      parameters: [pathParam("id"), idempotencyKey(true)],
      requestBody: body({ type: "object", properties: { comment: str } }),
      responses: { 200: ok(obj({ creditedAmount: numT, replacement: ref("SupplierReplacementDetail") })), ...errors(400, 401, 403, 404, 409, 422) },
    },
  },
  "/supplier/replacements/{id}/assign": {
    post: {
      summary: "Поставщик: кто выполнит согласованную замену",
      description: "Ровно одно из двух: courierId — отдельное задание доставщику, orderId — отвезти вместе с незакрытым заказом этого магазина.",
      security: auth,
      parameters: [pathParam("id"), idempotencyKey(false)],
      requestBody: body({ type: "object", properties: { courierId: str, orderId: str } }),
      responses: { 200: ok(obj({ replacement: ref("SupplierReplacementDetail") })), ...errors(400, 401, 403, 404, 409, 422) },
    },
  },
  "/supplier/returned": {
    get: {
      summary: "Поставщик: возвращённые товары",
      description: "Товар, забранный у магазинов при замене. В остаток возвращается только статусом BACK_TO_STOCK. statuses — справочник для выбора.",
      security: auth,
      parameters: [queryParam("status", "Один статус", returnedStatus), ...list],
      responses: {
        200: ok(obj({ serverTime: dateTime, counts, statuses: arr(obj({ value: returnedStatus, label: str, final: bool })), items: arr(ref("ReturnedItem")), nextCursor: strNull })),
        ...errors(400, 401, 403),
      },
    },
  },
  "/supplier/returned/{id}": {
    put: {
      summary: "Поставщик: новый статус возвращённого товара",
      description: "BACK_TO_STOCK — вернуть в остаток, WRITTEN_OFF — списать, DISPOSED — утилизировать. Окончательный статус больше не меняется (422). Повтор с тем же статусом ничего не меняет.",
      security: auth,
      parameters: [pathParam("id")],
      requestBody: body({ type: "object", required: ["status"], properties: { status: returnedStatus, comment: str } }),
      responses: { 200: ok(obj({ item: ref("ReturnedItem") })), ...errors(400, 401, 403, 404, 422) },
    },
  },
  "/supplier/commission": {
    get: {
      summary: "Поставщик: комиссия платформы",
      description: "Счёт выставляется 1-го числа за прошлый месяц по полученным заказам, оплатить до 10-го. Оплата вне платформы, её отмечает администратор.",
      security: auth,
      responses: {
        200: ok(
          obj({
            rate: { ...numT, description: "Ставка для новых заказов, %" },
            individualRate: { ...bool, description: "true — своя ставка поставщика, false — стандартная платформы" },
            toPay: { ...numT, description: "Сумма неоплаченных счетов" },
            overdue: { ...numT, description: "Из них просрочено" },
            currentMonth: obj({ period: day, orders: int, turnover: numT, amount: numT }, "Начислено за текущий месяц (счёт ещё не выставлен)"),
            invoices: arr(
              obj({
                id: str,
                number: int,
                period: { ...day, description: "Первый день месяца, за который счёт" },
                orders: int,
                turnover: numT,
                amount: numT,
                dueDate: day,
                status: { type: "string", enum: ["ISSUED", "PAID", "CANCELLED"] },
                statusText: str,
                isOverdue: bool,
                paidAt: dateTimeNull,
                comment: strNull,
              }),
            ),
          }),
        ),
        ...errors(401, 403),
      },
    },
  },
  "/supplier/profile": {
    get: {
      summary: "Поставщик: профиль компании и условия заказа",
      security: auth,
      responses: { 200: ok(obj({ profile: ref("SupplierProfile") })), ...errors(401, 403) },
    },
    put: {
      summary: "Поставщик: изменить профиль и условия заказа",
      description: "Все поля по желанию, меняются только переданные. ИНН не меняется. Территорию офиса берут из GET /territories. Логотип — PUT /supplier/profile/logo.",
      security: auth,
      requestBody: body({
        type: "object",
        properties: {
          displayName: str,
          legalName: str,
          legalAddress: str,
          phone: { ...str, example: "+998901234567" },
          extraPhones: arr(str, "До 5 дополнительных телефонов"),
          email: str,
          website: strNull,
          contactPerson: str,
          description: strNull,
          officeTerritoryId: str,
          officeAddress: str,
          officeLat: numT,
          officeLng: numT,
          minOrderTotal: numNull,
          orderCutoffHour: intNull,
          creditOverLimitBlock: bool,
          skipAssembly: bool,
        },
      }),
      responses: { 200: ok(obj({ changed: bool, profile: ref("SupplierProfile") })), ...errors(400, 401, 403, 422) },
    },
  },
  "/supplier/profile/logo": {
    put: {
      summary: "Поставщик: новый логотип",
      security: auth,
      requestBody: { required: true, content: { "multipart/form-data": { schema: { type: "object", required: ["logo"], properties: { logo: { type: "string", format: "binary" } } } } } },
      responses: { 200: ok(obj({ profile: ref("SupplierProfile") })), ...errors(400, 401, 403, 422) },
    },
  },
  "/supplier/territory": {
    get: {
      summary: "Поставщик: территория доставки",
      description: "Выбранные территории с днями доставки и закреплённым доставщиком. Справочник всех территорий — GET /territories.",
      security: auth,
      responses: { 200: ok(ref("SupplierTerritory")), ...errors(401, 403) },
    },
    put: {
      summary: "Поставщик: задать территорию доставки",
      description: "Итоговый список. Выбор региона или города охватывает все его районы. Оставшиеся территории сохраняют дни и доставщика.",
      security: auth,
      requestBody: body({ type: "object", required: ["territoryIds"], properties: { territoryIds: arr(str) } }),
      responses: { 200: ok({ allOf: [obj({ changed: bool }), ref("SupplierTerritory")] }), ...errors(400, 401, 403, 422) },
    },
  },
  "/supplier/territory/terms": {
    put: {
      summary: "Поставщик: дни доставки и доставщик по территориям",
      description: "Меняются только переданные территории. Все 7 дней = каждый день. courierId не из команды доставщиков сохраняется как «не закреплён».",
      security: auth,
      requestBody: body({
        type: "object",
        required: ["territories"],
        properties: { territories: arr(obj({ territoryId: str, weekdays: arr(int), courierId: strNull })) },
      }),
      responses: { 200: ok({ allOf: [obj({ changed: bool }), ref("SupplierTerritory")] }), ...errors(400, 401, 403, 422) },
    },
  },
  "/supplier/map": {
    get: {
      summary: "Поставщик: карта",
      description: "Офис, магазины с координатами и долгом, заказы у доставщиков и в пути, территория доставки.",
      security: auth,
      responses: {
        200: ok(
          obj({
            office: { type: ["object", "null"], properties: { lat: numT, lng: numT, address: str } },
            shops: arr(obj({ id: str, name: str, address: str, phone: str, lat: numT, lng: numT, balance: numT, tone })),
            deliveries: arr(
              obj({ id: str, number: int, status: str, statusText: str, shopId: str, shopName: str, address: str, lat: numNull, lng: numNull, courier: { ...idName, type: ["object", "null"] }, total: numT }),
            ),
            territories: arr(obj({ territoryId: str, label: str })),
          }),
        ),
        ...errors(401, 403),
      },
    },
  },
  "/supplier/audit": {
    get: {
      summary: "Поставщик: журнал действий",
      description: "Кто и что менял в компании, новые сверху. sections — справочник разделов для фильтра entity.",
      security: auth,
      parameters: [
        queryParam("entity", "Раздел (value из sections)"),
        queryParam("q", "ID объекта или действие"),
        queryParam("page", "Страница, с 1", int),
        queryParam("limit", "На странице, по умолчанию 50, не больше 100", int),
      ],
      responses: {
        200: ok(
          obj({
            page: int,
            limit: int,
            total: int,
            pages: int,
            sections: arr(obj({ value: str, label: str })),
            entries: arr(
              obj({
                id: str,
                createdAt: dateTime,
                actorName: { ...strNull, description: "null — действие системы" },
                actorRole: str,
                onBehalfOfName: strNull,
                entity: str,
                entityText: str,
                entityId: strNull,
                action: str,
                comment: strNull,
                changes: arr(obj({ field: str, old: {}, new: {} })),
                source: str,
              }),
            ),
          }),
        ),
        ...errors(401, 403),
      },
    },
  },
};
