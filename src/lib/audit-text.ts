// Журнал действий человеческим языком: вместо «minorder.create» и JSON —
// «Новая минимальная сумма заказа», «Остаток: 185 → 214». Без глаголов в прошедшем времени,
// чтобы не гадать род сотрудника («изменил/изменила»).
import type { AuditChange } from "@/lib/audit";

const EXACT: Record<string, string> = {
  "stock.income": "Приход товара",
  "stock.write_off": "Списание товара",
  "stock.initial": "Начальный остаток",
  "stock.adjustment": "Исправление остатка",
  "stock.back_to_stock": "Возврат на склад",
  "stock.threshold": "Порог «мало товара»",
  "units.update": "Цены и единицы товара",
  "unit.link": "Связь единиц товара",
  "catalog.import": "Загрузка товаров из Excel",
  "debt.remind": "Напоминание о долге",
  "debt.payment": "Оплата долга",
  "credit.update": "Работа в долг: условия",
  credit: "Зачёт деньгами",
  correction: "Корректировка долга",
  "act.send": "Акт сверки отправлен магазину",
  "salesMode.update": "Как вы продаёте",
  "territory.update": "Районы доставки",
  "territory.courier": "Районы доставщика",
  "territory.split": "Районы между доставщиками",
  "territory.schedule": "Дни доставки",
  "terms.update": "Условия оплаты",
  "minorder.create": "Новая минимальная сумма заказа",
  "minorder.update": "Минимальная сумма заказа",
  "minorder.delete": "Удалена минимальная сумма заказа",
  "cash.accept": "Приняты наличные у доставщика",
  "password.reset": "Сброс пароля сотрудника",
  "delivers.update": "Кто развозит заказы",
  "profile.update": "Профиль компании",
  "dealerDebt.update": "Чей долг магазина",
  "commission.update": "Комиссия",
  assign: "Назначен доставщик",
  place: "Заказ оформлен",
  cancel: "Заказ отменён",
  "cancel.request": "Просьба отменить заказ",
  complete: "Заказ завершён",
  issue: "Проблема с заказом",
  "delivery.start": "Доставка начата",
  "delivery.confirm": "Доставка подтверждена",
  "item.forced_add": "Принудительная продажа: товар добавлен",
  "item.forced_remove": "Принудительная продажа: товар убран",
  "forced.request": "Принудительная продажа: запрос магазину",
  "forced.withdraw": "Принудительная продажа отозвана",
  "status.ready_assign": "Заказ готов к доставке",
};

const NOUN: Record<string, [create: string, update: string, del: string]> = {
  Product: ["Новый товар", "Изменение товара", "Удалён товар"],
  ProductUnit: ["Новая единица товара", "Цена или единица товара", "Удалена единица товара"],
  Category: ["Новая категория", "Изменение категории", "Удалена категория"],
  BonusPromotion: ["Новая акция", "Изменение акции", "Удалена акция"],
  SupplierMember: ["Новый сотрудник", "Изменение сотрудника", "Удалён сотрудник"],
  Dealer: ["Новый дилер", "Изменение дилера", "Удалён дилер"],
  MinOrderLimit: ["Новая минимальная сумма заказа", "Минимальная сумма заказа", "Удалена минимальная сумма заказа"],
  Supplier: ["Компания создана", "Настройки компании", "Компания удалена"],
  Replacement: ["Заявка на замену", "Решение по замене", "Заявка на замену удалена"],
  ReturnedItem: ["Возвращённый товар", "Возвращённый товар: решение", "Возвращённый товар удалён"],
  Order: ["Заказ оформлен", "Изменение заказа", "Заказ удалён"],
  ShopAccount: ["Счёт магазина", "Долг и кредит магазина", "Счёт магазина удалён"],
  Shop: ["Новый магазин", "Изменение магазина", "Магазин удалён"],
};

export function auditTitle(action: string, entity: string): string {
  if (EXACT[action]) return EXACT[action];
  if (action.startsWith("status.")) return entity === "Order" ? "Статус заказа" : "Изменение статуса";
  if (action.startsWith("stock.")) return "Остаток товара";
  if (action.startsWith("problem.")) return "Решение по проблеме с заказом";
  if (action.startsWith("bulk.")) return "Изменение сразу нескольких товаров";
  if (action.startsWith("antifraud.")) return "Проверка цены";
  const noun = NOUN[entity];
  const verb = action.split(".").pop() ?? action;
  if (noun) return verb === "create" ? noun[0] : verb === "delete" ? noun[2] : noun[1];
  return "Изменение";
}

// Подписи полей; поле без подписи не показываем (это служебные данные)
const FIELD: Record<string, string> = {
  name: "Название",
  brand: "Бренд",
  sku: "Артикул",
  description: "Описание",
  weightKg: "Вес, кг",
  price: "Цена",
  physicalQty: "Остаток",
  qty: "Количество",
  baseQty: "Штук в единице",
  amount: "Сумма",
  creditLimit: "Лимит долга",
  creditAllowed: "Работа в долг",
  paymentTermDays: "Срок оплаты, дней",
  isActive: "Включено",
  isBlocked: "Заблокирован",
  lowStockThreshold: "Порог «мало товара»",
  markupPercent: "Наценка, %",
  commissionRate: "Комиссия, %",
  defaultCommissionRate: "Комиссия, %",
  role: "Роль",
  salesMode: "Как продаёте",
  status: "Статус",
  reason: "Причина",
  receivedAmount: "Принято денег",
  creditedAmount: "Зачтено деньгами",
  delivers: "Развозит заказы",
  dealerDebt: "Чей долг магазина",
  displayName: "Название для магазинов",
  legalName: "Название юрлица",
  phone: "Телефон",
  email: "Email",
  website: "Сайт",
  address: "Адрес",
  legalAddress: "Юридический адрес",
  contactName: "Контактное лицо",
  orderCutoffHour: "Приём заказов до, ч",
  limit: "Минимальная сумма",
  repeatable: "Повторять",
  startsAt: "Начало",
  endsAt: "Конец",
};

const VALUE: Record<string, string> = {
  SELF: "Сам развожу",
  COURIERS: "Через доставщиков",
  DEALERS: "Через дилеров",
  FACTORY: "Долг перед заводом",
  DEALER: "Долг перед дилером",
  OWNER: "Владелец",
  ADMIN: "Администратор",
  COURIER: "Доставщик",
  CASH: "Наличные",
  CARD: "Картой",
  TRANSFER: "Перевод",
};

const ID = /^c[a-z0-9]{20,}$/;

export type AuditLine = { label: string; old: string; new: string } | { label: string; changed: true };

// Значение для людей: «Да/Нет», «1 000», без JSON и служебных id. null — не показывать поле.
function show(v: unknown, status?: Record<string, string>): string | null {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Да" : "Нет";
  if (typeof v === "number" || (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v))) {
    const n = Number(v);
    return Number.isInteger(n) ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0") : String(Math.round(n * 1000) / 1000).replace(".", ",");
  }
  if (typeof v === "string") {
    if (ID.test(v)) return null;
    if (status?.[v]) return status[v];
    if (VALUE[v]) return VALUE[v];
    if (/^\d{4}-\d{2}-\d{2}T/.test(v)) return v.slice(8, 10) + "." + v.slice(5, 7) + "." + v.slice(0, 4);
    return v.length > 60 ? v.slice(0, 57) + "…" : v;
  }
  if (typeof v === "object" && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    if ("amount" in o) return [typeof o.name === "string" ? o.name : null, show(o.amount)].filter(Boolean).join(": ");
    if (typeof o.name === "string") return o.name;
  }
  return null;
}

export function auditLines(changes: AuditChange[] | null | undefined, status?: Record<string, string>): AuditLine[] {
  const out: AuditLine[] = [];
  for (const c of changes ?? []) {
    const label = FIELD[c.field];
    if (!label) continue;
    const a = show(c.old, status);
    const b = show(c.new, status);
    if (a !== null && b !== null && a === b) continue; // «0.4» → 0.4 — на деле не менялось
    out.push(a === null || b === null ? { label, changed: true } : { label, old: a, new: b });
  }
  return out;
}
