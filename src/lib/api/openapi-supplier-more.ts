// Описание разделов кабинета поставщика «Ещё»: замены, возвращённые товары, комиссия
// платформы, профиль компании, территория доставки, карта, журнал действий; выгрузки в Excel
// и загрузка каталога из Excel.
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
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const tone = { type: "string", enum: ["overdue", "due", "prepay", "none"] };

export const supplierMoreSchemas = {
  ImportPlan: obj({
    newProducts: arr(str, "Новые товары"),
    newUnits: arr(str, "Новые единицы у существующих товаров"),
    prices: arr(obj({ label: str, old: numNull, new: numT, drop: { ...bool, description: "Снижение на 30% и больше — на проверку администратору" } })),
    incomes: arr(obj({ label: str, qty: numT }), "Приход на склад"),
    unchanged: { ...int, description: "Строк без изменений" },
  }),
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
    inn: { ...strNull, description: "Можно указать один раз, если ИНН ещё нет; заполненный меняет только администратор платформы" },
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
      minOrderLimits: arr(obj({ id: str, name: str, amount: numT, territoryCount: int }), "Минимальная сумма заказа — по районам, см. /supplier/min-order"),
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
  MinOrderLimits: obj({
    limits: arr(obj({ id: str, name: str, amount: numT, territoryIds: arr(str, "Районы, где действует лимит") }), "По возрастанию суммы"),
    territories: arr(obj({ territoryId: str, name: str, label: str, limitId: { ...strNull, description: "null — в районе нет минимума" } })),
    freeCount: { ...int, description: "Районов без минимума" },
  }),
  SupplierTerritory: obj({
    shopsCovered: { ...int, description: "Магазинов на выбранной территории" },
    territories: arr(
      obj({
        territoryId: str,
        name: str,
        label: { ...str, description: "Полное название: регион · город · район" },
        weekdays: arr(int, "1 — понедельник … 7 — воскресенье; пусто — каждый день"),
        minOrderLimitId: { ...strNull, description: "Лимит минимальной суммы заказа района (/supplier/min-order); null — без минимума" },
        courierId: strNull,
        courierName: strNull,
      }),
    ),
    couriers: arr(idName, "Кого можно закрепить за территорией"),
    schedule: arr(
      obj({ territoryId: str, courierId: str, weekdays: arr(int, "Дни выезда этого доставщика в район; пусто — закреплён, дни не отмечены") }),
      "Расписание: район → доставщики → дни. Один день района — у одного доставщика",
    ),
    orderCutoffHour: { ...intNull, description: "Приём заказов до этого часа; null — можно на сегодня" },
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
          minOrderTotal: { ...numNull, deprecated: true, description: "Устарело: не меняет ничего, минимум теперь по районам (/supplier/min-order)" },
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
  "/supplier/territory/split": {
    put: {
      summary: "Поставщик: шаг 2 — кто в какой район ездит",
      description: "Меняются только переданные районы. Новый доставщик района — без дней; снятый с района теряет его дни.",
      security: auth,
      requestBody: body({ type: "object", required: ["territories"], properties: { territories: arr(obj({ territoryId: str, courierIds: arr(str) })) } }),
      responses: { 200: ok({ allOf: [obj({ changed: bool }), ref("SupplierTerritory")] }), ...errors(400, 401, 403, 422) },
    },
  },
  "/supplier/min-order": {
    get: {
      summary: "Поставщик: минимальная сумма заказа по районам",
      description: "Лимиты поставщика (название, сумма, районы) и все его районы с limitId. Район — не больше чем в одном лимите; без лимита — без минимума.",
      security: auth,
      responses: { 200: ok(ref("MinOrderLimits")), ...errors(401, 403) },
    },
    post: {
      summary: "Поставщик: новый лимит минимальной суммы",
      description: "Районы из другого лимита переходят в этот. Магазинам, у которых минимум изменился, приходит уведомление.",
      security: auth,
      requestBody: body({ type: "object", required: ["name", "amount", "territoryIds"], properties: { name: str, amount: numT, territoryIds: arr(str) } }),
      responses: { 201: ok({ allOf: [obj({ id: str }), ref("MinOrderLimits")] }), ...errors(400, 401, 403, 422) },
    },
  },
  "/supplier/min-order/{id}": {
    put: {
      summary: "Поставщик: изменить лимит",
      description: "Любые из name, amount, territoryIds. territoryIds — итоговый список: не названные районы лимита остаются без минимума, названные из других лимитов переходят в этот.",
      security: auth,
      parameters: [{ name: "id", in: "path", required: true, schema: str }],
      requestBody: body({ type: "object", properties: { name: str, amount: numT, territoryIds: arr(str) } }),
      responses: { 200: ok({ allOf: [obj({ changed: bool }), ref("MinOrderLimits")] }), ...errors(400, 401, 403, 422) },
    },
    delete: {
      summary: "Поставщик: удалить лимит",
      description: "Районы лимита остаются без минимальной суммы.",
      security: auth,
      parameters: [{ name: "id", in: "path", required: true, schema: str }],
      responses: { 200: ok({ allOf: [obj({ ok: bool }), ref("MinOrderLimits")] }), ...errors(401, 403, 422) },
    },
  },
  "/supplier/couriers/{id}/schedule": {
    put: {
      summary: "Поставщик: районы и дни одного доставщика",
      description: "id — из GET /supplier/couriers. Передаются все районы доставщика; не названные с него снимаются, остальные доставщики не меняются. Один день района у двух доставщиков — 422.",
      security: auth,
      parameters: [{ name: "id", in: "path", required: true, schema: str }],
      requestBody: body({ type: "object", required: ["places"], properties: { places: arr(obj({ territoryId: str, weekdays: arr(int) })) } }),
      responses: { 200: ok({ allOf: [obj({ changed: bool }), ref("SupplierTerritory")] }), ...errors(400, 401, 403, 422) },
    },
  },
  "/supplier/territory/schedule": {
    put: {
      summary: "Поставщик: шаг 3 — дни выезда доставщиков",
      description:
        "Строки переданных районов заменяют их расписание целиком (доставщики района, которых нет в строках, снимаются). " +
        "courierId null — дни района без доставщика. Один день района у двух доставщиков — 422. Дни района для магазинов = объединение дней.",
      security: auth,
      requestBody: body({
        type: "object",
        required: ["rows"],
        properties: { rows: arr(obj({ territoryId: str, courierId: strNull, weekdays: arr(int) })), orderCutoffHour: { ...intNull, description: "Необязательно: 1–23 или null" } },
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
  "/supplier/export/{kind}": {
    get: {
      summary: "Поставщик: выгрузка в Excel",
      description: "Файл .xlsx, как кнопка «Excel» на сайте. kind: orders — заказы (?status=), debts — магазины и долги, report — отчёт (?period=, ?from=, ?to=, не длиннее 400 дней), catalog — каталог с ценами и остатком (он же шаблон для загрузки).",
      security: auth,
      parameters: [
        { name: "kind", in: "path", required: true, schema: { type: "string", enum: ["orders", "debts", "report", "catalog"] } },
        queryParam("status", "Для orders: all, active, closed или статус"),
        queryParam("period", "Для report: day, week, month, quarter, year, custom"),
        queryParam("from", "Для report custom: первый день", day),
        queryParam("to", "Для report custom: последний день", day),
      ],
      responses: { 200: { description: "Файл Excel", content: { [XLSX]: { schema: { type: "string", format: "binary" } } } }, ...errors(400, 401, 403, 404) },
    },
  },
  "/shop/export/{kind}": {
    get: {
      summary: "Магазин: выгрузка в Excel",
      description: "orders — заказы (?status=), debts — долги по поставщикам (только владелец магазина).",
      security: auth,
      parameters: [{ name: "kind", in: "path", required: true, schema: { type: "string", enum: ["orders", "debts"] } }, queryParam("status", "Для orders: all, active, closed или статус")],
      responses: { 200: { description: "Файл Excel", content: { [XLSX]: { schema: { type: "string", format: "binary" } } } }, ...errors(401, 403, 404) },
    },
  },
  "/supplier/catalog/import": {
    post: {
      summary: "Поставщик: проверить файл Excel для загрузки каталога (шаг 1)",
      description:
        "Ничего не меняет. Показывает, что изменится, и какие строки будут пропущены (rowErrors). Строка сопоставляется с товаром по артикулу, без артикула — по названию; " +
        "пустая цена не меняет цену. Чтобы применить, отправьте payload без изменений в POST /supplier/catalog/import/apply. Шаблон — GET /supplier/export/catalog.",
      security: auth,
      requestBody: { required: true, content: { "multipart/form-data": { schema: { type: "object", required: ["file"], properties: { file: { type: "string", format: "binary", description: ".xlsx до 5 МБ, до 5000 строк" } } } } } },
      responses: {
        200: ok(obj({ fileName: str, rows: int, plan: ref("ImportPlan"), rowErrors: arr(str), payload: arr(arr({}), "Разобранные строки для шага 2") })),
        ...errors(400, 401, 403, 422),
      },
    },
  },
  "/supplier/catalog/import/apply": {
    post: {
      summary: "Поставщик: применить загрузку каталога (шаг 2)",
      description: "Создаёт товары и единицы, меняет цены (снижение на 30% и больше уходит на проверку), приходует товар. Строки проверяются заново. Idempotency-Key обязателен.",
      security: auth,
      parameters: [idempotencyKey(true)],
      requestBody: body({ type: "object", required: ["payload"], properties: { payload: arr(arr({})), fileName: str } }),
      responses: { 200: ok(obj({ done: bool, plan: ref("ImportPlan") })), ...errors(400, 401, 403, 409, 422) },
    },
  },
  "/supplier/units/{id}/link": {
    put: {
      summary: "Поставщик: связь «коробка = N штук»",
      description: "Остаток ведётся в базовой единице того же товара, эта единица продаётся из него. baseUnitId: null — убрать связь. Запрос задаёт итог.",
      security: auth,
      parameters: [pathParam("id")],
      requestBody: body({ type: "object", required: ["baseUnitId"], properties: { baseUnitId: strNull, ratio: { ...numNull, description: "Сколько базовых единиц в одной этой" } } }),
      responses: { 200: ok(obj({ changed: bool, product: {} })), ...errors(400, 401, 403, 404, 422) },
    },
  },
  "/supplier/home": {
    get: {
      summary: "Поставщик: главная",
      description: "Выручка за сегодня и к вчера, заказы по статусам, долги магазинов, «Сделать сейчас» (todo: key, label, count, urgent). До одобрения поставщика — application со статусом заявки; доступно и неактивному поставщику.",
      security: auth,
      responses: {
        200: ok(
          obj({
            supplier: obj({ id: str, name: str, logo: strNull, status: str, statusText: str }),
            me: obj({ fullName: str, role: str, roleText: str, delivers: bool }),
            application: {
              type: ["object", "null"],
              properties: { status: str, statusText: str, moderationComment: strNull, canResubmit: bool, history: arr(obj({ from: strNull, to: str, toText: str, comment: strNull, at: dateTime })) },
            },
            revenue: obj({ today: numT, ordersToday: int, yesterday: numT, changePercent: intNull }),
            orders: obj({ byStatus: counts, inWork: int }),
            debts: {},
            team: obj({ admins: int, couriers: int }),
            territories: int,
            todo: arr(
              obj({
                key: { type: "string", enum: ["placed", "problems", "cancelRequests", "overdueDebts", "ready", "myDeliveries", "replacements", "lowStock", "overdueCommission"] },
                label: str,
                count: int,
                urgent: bool,
              }),
            ),
          }),
        ),
        ...errors(401, 403),
      },
    },
  },
  "/supplier/application/resubmit": {
    post: {
      summary: "Поставщик: отправить заявку на проверку повторно",
      description: "После «Нужны сведения» или отказа: сначала исправьте профиль (PUT /supplier/profile), затем отправьте. Ответ — как GET /supplier/home.",
      security: auth,
      responses: { 200: ok({}), ...errors(401, 403, 422) },
    },
  },
  "/supplier/delivery": {
    get: {
      summary: "Поставщик: режим доставки",
      description: "selfDelivery — развожу ли я сам (переключается PUT /supplier/team/{memberId} { delivers }), мои доставки, кто развозит и сколько у кого в работе.",
      security: auth,
      responses: {
        200: ok(
          obj({
            memberId: str,
            selfDelivery: bool,
            mine: { type: ["object", "null"], properties: { assigned: int, inTransit: int, problems: int, replacements: int } },
            readyToAssign: int,
            deliverers: arr(obj({ memberId: str, userId: str, name: str, role: str, roleText: str, me: bool, activeOrders: int })),
          }),
        ),
        ...errors(401, 403),
      },
    },
  },
  "/supplier/documents/picking": {
    get: {
      summary: "Поставщик: лист сборки",
      description: "Товар → сколько всего → по каким магазинам. ?ids= — отмеченные заказы через запятую, иначе все к сборке (принят … назначен доставщик).",
      security: auth,
      parameters: [queryParam("ids", "id заказов через запятую"), queryParam("date", "День доставки", day), queryParam("courier", "id доставщика")],
      responses: {
        200: ok(
          obj({
            date: { ...day, type: ["string", "null"] },
            courierId: strNull,
            orders: arr(obj({ id: str, number: int, shopName: str, status: str, statusText: str })),
            lines: arr(obj({ name: str, unitLabel: str, total: numT, byShop: arr(obj({ orderNumber: int, shopName: str, qty: numT, bonus: bool })) })),
          }),
        ),
        ...errors(400, 401, 403),
      },
    },
  },
  "/supplier/documents/shipping": {
    get: {
      summary: "Поставщик: накладные на отгрузку",
      description: "По одной на заказ. Параметры как у листа сборки. paymentRequired — сколько получить при доставке сверх доступного кредита.",
      security: auth,
      parameters: [queryParam("ids", "id заказов через запятую"), queryParam("date", "День доставки", day), queryParam("courier", "id доставщика")],
      responses: { 200: ok(obj({ supplier: obj({ name: str, inn: strNull, phone: str, address: str }), invoices: arr({ type: "object" }) })), ...errors(400, 401, 403) },
    },
  },
  "/me/settings": {
    put: {
      summary: "Настройки уведомлений",
      description: "pushEnabled — push на телефоны, telegramNotify — уведомления в чат Telegram-бота. Ответ — как GET /me.",
      security: auth,
      requestBody: body({ type: "object", properties: { pushEnabled: bool, telegramNotify: bool } }),
      responses: { 200: ok({}), ...errors(400, 401) },
    },
  },
  "/me/telegram": {
    post: {
      summary: "Привязать Telegram",
      description: "Одноразовая ссылка на бота: человек открывает её и делится номером — чат привязывается (вход по коду и уведомления). 503, если бот не настроен.",
      security: auth,
      responses: { 200: ok(obj({ url: str })), 503: { description: "telegram_not_configured, telegram_unavailable", content: { "application/json": { schema: error } } }, ...errors(401) },
    },
    delete: {
      summary: "Отвязать Telegram",
      security: auth,
      responses: { 200: ok({}), ...errors(401) },
    },
  },
  "/me/telegram-app": {
    get: {
      summary: "Бот программы в Telegram",
      description: "Ссылка на отдельный бот OptoLink (уведомления о заказах и платформа внутри Telegram). Человек нажимает «Старт»: если этот Telegram уже подключён к боту кодов — чат привязывается сразу, иначе бот просит «Поделиться номером». url = null — бот не настроен (тогда уведомления идут через бот кодов, /me/telegram).",
      security: auth,
      responses: { 200: ok(obj({ url: { type: "string", nullable: true }, linked: bool })), 503: { description: "telegram_unavailable", content: { "application/json": { schema: error } } }, ...errors(401) },
    },
    delete: {
      summary: "Отключить бот программы",
      description: "Ответ — как GET /me.",
      security: auth,
      responses: { 200: ok({}), ...errors(401) },
    },
  },
  "/me/delete": {
    post: {
      summary: "Удалить свой аккаунт",
      description: "Пароль и confirm: true. Имя, телефон, пароль, сессии и уведомления удаляются сразу; заказы и долги остаются у организаций без имени и телефона. Токен перестаёт работать.",
      security: auth,
      requestBody: body({ type: "object", required: ["password", "confirm"], properties: { password: str, confirm: { type: "boolean", const: true } } }),
      responses: { 200: ok(obj({ deleted: bool })), ...errors(400, 401, 403) },
    },
  },
  "/legal/privacy": {
    get: {
      summary: "Политика конфиденциальности",
      description: "Без входа. Тот же текст, что на странице /privacy, блоками: heading, paragraph, list. ?lang=ru|uz.",
      parameters: [queryParam("lang", "ru или uz")],
      responses: {
        200: ok(
          obj({
            locale: str,
            title: str,
            updated: str,
            operator: str,
            contact: obj({ email: str, phone: strNull }),
            url: str,
            accountDeletionUrl: str,
            blocks: arr(obj({ type: { type: "string", enum: ["heading", "paragraph", "list"] }, text: str, items: arr(str) })),
          }),
        ),
      },
    },
  },
};
