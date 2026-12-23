// Правила заказа без БД (покрыто тестами). ТЗ п. 21–28, 50–51.
import type { OrderItemKind, OrderStatus, PaymentMethod, UnitKind } from "@/generated/prisma/enums";

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  DRAFT: "Черновик",
  PLACED: "Оформлен",
  ACCEPTED: "Принят поставщиком",
  ASSEMBLING: "Собирается",
  READY: "Готов к доставке",
  ASSIGNED: "Назначен доставщику",
  IN_TRANSIT: "В пути",
  DELIVERED: "Доставлен",
  COMPLETED: "Завершён",
  CANCELLED_BY_SHOP: "Отменён магазином",
  CANCELLED_BY_SUPPLIER: "Отменён поставщиком",
  REJECTED: "Отклонён поставщиком",
  NOT_DELIVERED: "Не доставлен",
  PARTIALLY_ACCEPTED: "Частично принят",
  NEEDS_CONFIRMATION: "Требует подтверждения",
  DELIVERY_PROBLEM: "Проблема при доставке",
};

export const ORDER_STATUS_COLOR = {
  // Каждый шаг своим цветом: новый — фиолетовый, принят — индиго, сборка — янтарный, готов — бирюзовый,
  // назначен — голубой, в пути — небесный, получен — зелёный, проблема — красный, отменён — серый
  DRAFT: "gray",
  PLACED: "violet",
  ACCEPTED: "indigo",
  ASSEMBLING: "amber",
  READY: "teal",
  ASSIGNED: "cyan",
  IN_TRANSIT: "sky",
  DELIVERED: "green",
  COMPLETED: "green",
  CANCELLED_BY_SHOP: "gray",
  CANCELLED_BY_SUPPLIER: "gray",
  REJECTED: "gray",
  NOT_DELIVERED: "red",
  PARTIALLY_ACCEPTED: "orange",
  NEEDS_CONFIRMATION: "orange",
  DELIVERY_PROBLEM: "red",
} as const satisfies Record<OrderStatus, string>;

// Магазину — статус простыми словами и только тремя цветами: красный — нужна реакция или не вышло,
// жёлтый — в работе у поставщика, зелёный — едет или получен
export const SHOP_ORDER_LABEL: Record<OrderStatus, string> = {
  DRAFT: "В корзине",
  PLACED: "Ждёт поставщика",
  ACCEPTED: "Принят",
  ASSEMBLING: "Собирают",
  READY: "Собран",
  ASSIGNED: "Скоро выедет",
  IN_TRANSIT: "Едет к вам",
  DELIVERED: "Привезли",
  COMPLETED: "Получен",
  PARTIALLY_ACCEPTED: "Получен частично",
  NEEDS_CONFIRMATION: "Нужен ваш ответ",
  DELIVERY_PROBLEM: "Проблема с доставкой",
  NOT_DELIVERED: "Не привезли",
  CANCELLED_BY_SHOP: "Вы отменили",
  CANCELLED_BY_SUPPLIER: "Поставщик отменил",
  REJECTED: "Поставщик отклонил",
};
export type Tone = "red" | "yellow" | "green" | "gray";
export const SHOP_ORDER_TONE: Record<OrderStatus, Tone> = {
  DRAFT: "gray",
  PLACED: "yellow",
  ACCEPTED: "yellow",
  ASSEMBLING: "yellow",
  READY: "yellow",
  ASSIGNED: "yellow",
  IN_TRANSIT: "green",
  DELIVERED: "green",
  COMPLETED: "green",
  PARTIALLY_ACCEPTED: "yellow",
  NEEDS_CONFIRMATION: "red",
  DELIVERY_PROBLEM: "red",
  NOT_DELIVERED: "red",
  CANCELLED_BY_SHOP: "red",
  CANCELLED_BY_SUPPLIER: "red",
  REJECTED: "red",
};

export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  CASH: "Наличные",
  CARD: "Банковская карта",
  TRANSFER: "Безналичный расчёт",
};

export const ITEM_KIND_LABEL: Record<OrderItemKind, string> = {
  REGULAR: "Обычная продажа",
  FORCED: "Обязательная продажа",
  BONUS: "Бонус",
};

// Заказ оформлен, но ещё не у доставщика в пути: резерв держится, магазин может отменить сам.
export const PRE_DELIVERY: OrderStatus[] = ["PLACED", "ACCEPTED", "ASSEMBLING", "READY", "ASSIGNED"];

// Закрытые состояния: резерва нет, действий нет.
export const CLOSED: OrderStatus[] = ["COMPLETED", "PARTIALLY_ACCEPTED", "NOT_DELIVERED", "CANCELLED_BY_SHOP", "CANCELLED_BY_SUPPLIER", "REJECTED"];

// Заказ получен магазином: дальше только корректирующие операции (ТЗ п. 66).
export const RECEIVED: OrderStatus[] = ["COMPLETED", "PARTIALLY_ACCEPTED"];

// В пути: магазин может только попросить отмену (ТЗ п. 28).
export function shopCanRequestCancel(status: OrderStatus) {
  return status === "IN_TRANSIT" || status === "DELIVERY_PROBLEM";
}

export const DELIVERY_ACTIVE: OrderStatus[] = ["ASSIGNED", "IN_TRANSIT", "DELIVERY_PROBLEM", "NEEDS_CONFIRMATION"];

// Действия поставщика по основному циклу (ТЗ п. 26).
export type SupplierOrderAction = "accept" | "assemble" | "ready" | "reject" | "cancel";

const SUPPLIER_TRANSITIONS: Record<SupplierOrderAction, { from: OrderStatus[]; to: OrderStatus }> = {
  accept: { from: ["PLACED"], to: "ACCEPTED" },
  assemble: { from: ["ACCEPTED"], to: "ASSEMBLING" },
  ready: { from: ["ASSEMBLING"], to: "READY" },
  reject: { from: ["PLACED"], to: "REJECTED" },
  cancel: { from: ["ACCEPTED", "ASSEMBLING", "READY", "ASSIGNED"], to: "CANCELLED_BY_SUPPLIER" },
};

export const SUPPLIER_ACTION_LABEL: Record<SupplierOrderAction, string> = {
  accept: "Принять заказ",
  assemble: "Начать сборку",
  ready: "Готов к доставке",
  reject: "Отклонить",
  cancel: "Отменить заказ",
};

// Вопрос в окне подтверждения перед действием поставщика
export const SUPPLIER_ACTION_CONFIRM: Record<SupplierOrderAction, string> = {
  accept: "Принять заказ?",
  assemble: "Начать сборку заказа?",
  ready: "Заказ собран и готов к доставке?",
  reject: "Отклонить заказ? Резерв снимется, магазин получит уведомление.",
  cancel: "Отменить заказ? Резерв снимется, магазин получит уведомление.",
};

export const SUPPLIER_ACTION_NEEDS_REASON: SupplierOrderAction[] = ["reject", "cancel"];

export function supplierOrderTransition(action: SupplierOrderAction, from: OrderStatus): OrderStatus | null {
  const t = SUPPLIER_TRANSITIONS[action];
  return t.from.includes(from) ? t.to : null;
}

export function availableSupplierOrderActions(from: OrderStatus): SupplierOrderAction[] {
  return (Object.keys(SUPPLIER_TRANSITIONS) as SupplierOrderAction[]).filter((a) => SUPPLIER_TRANSITIONS[a].from.includes(from));
}

// Магазин отменяет сам до начала доставки; после — только через запрос поставщику (ТЗ п. 28).
export function shopCanCancel(status: OrderStatus) {
  return PRE_DELIVERY.includes(status);
}

// Доставщика назначают на готовый заказ; переназначить можно, пока заказ не в пути (ТЗ п. 29).
export function canAssignCourier(status: OrderStatus) {
  return status === "READY" || status === "ASSIGNED";
}

// Обязательную продажу можно добавить до передачи доставщику (ТЗ п. 24).
// Тип уведомления магазину: поставщик изменил состав заказа (обязательная продажа).
// Пока уведомление не прочитано, на карточке заказа у магазина стоит метка «Изменён».
export const ORDER_CHANGED = "order.changed";

export function canEditForced(status: OrderStatus) {
  return ["PLACED", "ACCEPTED", "ASSEMBLING", "READY"].includes(status);
}

// Обязательная продажа — встречный запрос магазину. Позиции, на которые магазин ещё не согласился:
// пока они есть, заказ не принимается, не собирается и не уходит доставщику.
export function unconfirmedForced<T extends { kind: OrderItemKind; confirmedAt: Date | null }>(items: T[]) {
  return items.filter((i) => i.kind === "FORCED" && !i.confirmedAt);
}

// Состояние обязательной продажи в заказе: none — нечего подтверждать, draft — поставщик добавил
// позиции, но ещё не отправил запрос, pending — запрос у магазина
export type ForcedState = "none" | "draft" | "pending";
export function forcedState(order: { forcedRequestedAt: Date | null; items: { kind: OrderItemKind; confirmedAt: Date | null }[] }): ForcedState {
  if (unconfirmedForced(order.items).length === 0) return "none";
  return order.forcedRequestedAt ? "pending" : "draft";
}

// Дробное количество — только для весовых и объёмных единиц.
export function allowsFraction(kind: UnitKind) {
  return kind === "KG" || kind === "LITER";
}

export function validQty(kind: UnitKind, qty: number) {
  if (!Number.isFinite(qty) || qty <= 0) return false;
  if (allowsFraction(kind)) return Math.round(qty * 1000) === qty * 1000;
  return Number.isInteger(qty);
}

export function lineTotal(price: number, qty: number) {
  return Math.round(price * qty * 100) / 100;
}

// Стоимость заказа: бонусы бесплатны (ТЗ п. 51, 68).
export function orderTotal(items: { kind: OrderItemKind; price: number; qty: number }[]) {
  return Math.round(items.reduce((s, i) => s + (i.kind === "BONUS" ? 0 : lineTotal(i.price, i.qty)), 0) * 100) / 100;
}

export type Promotion = {
  id: string;
  triggerUnitId: string;
  triggerQty: number;
  giftUnitId: string;
  giftQty: number;
  repeatable: boolean;
  startsAt: Date;
  endsAt: Date;
  isActive: boolean;
};

// Сколько подарка положено по акции при заданном количестве основного товара.
export function bonusEntitlement(p: Promotion, boughtQty: number, now: Date) {
  if (!p.isActive || now < p.startsAt || now > p.endsAt) return 0;
  if (p.triggerQty <= 0 || boughtQty < p.triggerQty) return 0;
  const times = p.repeatable ? Math.floor(boughtQty / p.triggerQty + 1e-9) : 1;
  return times * p.giftQty;
}

// Подарки по всем акциям с учётом остатка: сверх доступного не выдаётся (ТЗ п. 51).
// available — доступный остаток подарочных единиц после резерва обычных позиций.
export function planBonuses(
  promotions: Promotion[],
  bought: Map<string, number>,
  available: Map<string, number>,
  now: Date,
) {
  const left = new Map(available);
  const plan: { promotionId: string; giftUnitId: string; qty: number; entitled: number }[] = [];
  for (const p of promotions) {
    const entitled = bonusEntitlement(p, bought.get(p.triggerUnitId) ?? 0, now);
    if (entitled <= 0) continue;
    const free = Math.max(0, left.get(p.giftUnitId) ?? 0);
    // Подарок выдаётся целыми порциями акции
    const portions = Math.floor(Math.min(entitled, free) / p.giftQty + 1e-9);
    const qty = portions * p.giftQty;
    left.set(p.giftUnitId, free - qty);
    plan.push({ promotionId: p.id, giftUnitId: p.giftUnitId, qty, entitled });
  }
  return plan;
}

// Строка истории заказа (ТЗ п. 27).
export function orderEventText(e: { type: string; fromStatus: OrderStatus | null; toStatus: OrderStatus | null; data: unknown }) {
  const d = (e.data ?? {}) as Record<string, string | number | null>;
  const line = () => `${d.name} — ${d.qty} ${d.unit}`;
  switch (e.type) {
    case "status":
      return e.fromStatus === "DRAFT" ? "Заказ оформлен" : `Статус: ${ORDER_STATUS_LABEL[e.toStatus!]}`;
    case "courier.assigned":
      if (!d.courierName) return d.previousCourierId ? "Доставщик заменён" : "Назначен доставщик";
      return d.previousCourierId ? `Доставщик заменён: ${d.courierName}` : `Назначен доставщик: ${d.courierName}`;
    case "courier.unassigned":
      return "Доставщик снят с заказа";
    case "item.forced_added":
      return `Добавлена обязательная продажа: ${line()}`;
    case "item.forced_removed":
      return `Убрана обязательная продажа: ${line()}`;
    case "forced.requested":
      return "Поставщик отправил магазину запрос на обязательную продажу";
    case "forced.withdrawn":
      return "Поставщик отозвал запрос на обязательную продажу";
    case "forced.accepted":
      return "Магазин согласился на обязательную продажу";
    case "forced.rejected":
      return "Магазин отклонил обязательную продажу, заказ отменён";
    case "delivery.confirmed":
      return d.received == null ? "Получение подтверждено по QR" : `Получение подтверждено по QR, получено ${d.received}`;
    case "delivery.problem":
      return "Доставщик сообщил о проблеме";
    case "delivery.not_delivered":
      return "Заказ не доставлен";
    case "cancel.requested":
      return "Магазин просит отменить заказ";
    case "cancel.approved":
      return "Поставщик согласовал отмену";
    case "cancel.declined":
      return "Поставщик отказал в отмене, доставка продолжается";
    case "problem.resolved":
      return `Проблема решена: ${d.resolution}`;
    case "correction":
      return `Корректировка суммы: ${d.amount}`;
    default:
      return e.type;
  }
}

export const ACTOR_ROLE_LABEL: Record<string, string> = {
  SHOP: "магазин",
  SUPPLIER_OWNER: "владелец поставщика",
  SUPPLIER_ADMIN: "администратор поставщика",
  COURIER: "доставщик",
  SUPER_ADMIN: "супер-администратор",
};

export function actorRoleText(role: string | null) {
  if (!role) return "";
  const [a, b] = role.split("→");
  return b ? `${ACTOR_ROLE_LABEL.SUPER_ADMIN} от имени: ${ACTOR_ROLE_LABEL[b] ?? b}` : (ACTOR_ROLE_LABEL[a] ?? a);
}

// История заказа для магазина — простыми словами («Едет к вам», «Вы оформили заказ»)
export function shopEventText(e: { type: string; fromStatus: OrderStatus | null; toStatus: OrderStatus | null; data: unknown }) {
  if (e.type === "status") return e.fromStatus === "DRAFT" ? "Вы оформили заказ" : SHOP_ORDER_LABEL[e.toStatus!];
  if (e.type === "delivery.confirmed") return "Вы приняли заказ";
  return orderEventText(e);
}

// Кто сделал шаг — для магазина: «Вы», «Поставщик», «Доставщик»
export function shopActorText(role: string | null) {
  const a = (role ?? "").split("→")[0];
  if (a.startsWith("SHOP")) return "Вы";
  if (a === "COURIER") return "Доставщик";
  if (a.startsWith("SUPPLIER")) return "Поставщик";
  if (a === "SUPER_ADMIN" || a === "SYSTEM" || a === "PLATFORM") return "Платформа";
  return "";
}

// Фильтр списков заказов: группы и отдельные статусы. Черновики (корзины) в списки не попадают.
export const ORDER_FILTERS: [string, string][] = [
  ["active", "В работе"],
  ["closed", "Закрытые"],
  ...(Object.entries(ORDER_STATUS_LABEL) as [OrderStatus, string][]).filter(([s]) => s !== "DRAFT"),
];

// Список заказов поставщика: 6 кнопок с цифрами. «Проблемы» первыми — их нужно решить раньше всего.
export type OrderBucket = "problems" | "new" | "work" | "ready" | "transit" | "closed";
export const ORDER_BUCKETS: { key: OrderBucket; label: string; statuses: OrderStatus[] }[] = [
  { key: "problems", label: "Проблемы", statuses: ["DELIVERY_PROBLEM", "NEEDS_CONFIRMATION"] },
  { key: "new", label: "Новые", statuses: ["PLACED"] },
  { key: "work", label: "Собираются", statuses: ["ACCEPTED", "ASSEMBLING"] },
  { key: "ready", label: "Готовы", statuses: ["READY"] },
  { key: "transit", label: "В пути", statuses: ["ASSIGNED", "IN_TRANSIT"] },
  { key: "closed", label: "Закрытые", statuses: CLOSED },
];

// Старые ссылки (?status=PLACED, READY…) подсвечивают свою кнопку
export function bucketOf(value: string): OrderBucket | null {
  const b = ORDER_BUCKETS.find((x) => x.key === value || x.statuses.includes(value as OrderStatus));
  return b?.key ?? null;
}

export function orderStatusFilter(value: string): { not: OrderStatus } | { in: OrderStatus[] } | OrderStatus {
  const bucket = ORDER_BUCKETS.find((b) => b.key === value);
  if (bucket) return { in: bucket.statuses };
  if (value === "active") return { in: (Object.keys(ORDER_STATUS_LABEL) as OrderStatus[]).filter((s) => s !== "DRAFT" && !CLOSED.includes(s)) };
  if (value === "closed") return { in: CLOSED };
  if (value in ORDER_STATUS_LABEL && value !== "DRAFT") return value as OrderStatus;
  return { not: "DRAFT" };
}

// ───────────── Условия заказа поставщика (П5) ─────────────

const TZ_OFFSET_MS = 5 * 3_600_000; // Ташкент, UTC+5 без перехода на летнее время

// Календарная дата в Ташкенте как UTC-полночь (так хранится deliveryDate).
export function tashkentDay(at: Date, plusDays = 0) {
  const local = new Date(at.getTime() + TZ_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + plusDays));
}

// 1 — понедельник … 7 — воскресенье
export function isoWeekday(day: Date) {
  return day.getUTCDay() === 0 ? 7 : day.getUTCDay();
}

export const WEEKDAY_SHORT = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

// Даты, на которые можно заказать доставку. До часа приёма — со следующего дня, после — через день;
// без часа приёма — с сегодняшнего дня. weekdays пусто — доставка каждый день.
export function deliveryDateOptions(now: Date, rules: { cutoffHour: number | null; weekdays: number[] }, horizonDays = 14) {
  const localHour = new Date(now.getTime() + TZ_OFFSET_MS).getUTCHours();
  const first = rules.cutoffHour === null ? 0 : localHour < rules.cutoffHour ? 1 : 2;
  const out: Date[] = [];
  for (let d = first; d < first + horizonDays; d++) {
    const day = tashkentDay(now, d);
    if (rules.weekdays.length === 0 || rules.weekdays.includes(isoWeekday(day))) out.push(day);
  }
  return out;
}

export function sameDay(a: Date, b: Date) {
  return a.toISOString().slice(0, 10) === b.toISOString().slice(0, 10);
}

// ───────────── Причины проблем доставки (Д3, Л6) ─────────────

export const PROBLEM_REASONS = {
  CLOSED: "Магазин закрыт / нет на месте",
  NO_MONEY: "Нет денег",
  REFUSED: "Отказ от заказа",
  ADDRESS: "Не нашёл адрес",
  OTHER: "Другое",
} as const;

export type ProblemReason = keyof typeof PROBLEM_REASONS;

export function isProblemReason(v: string): v is ProblemReason {
  return v in PROBLEM_REASONS;
}

// Л6: новый магазин «не прошёл проверку», только если его не было на месте или он отказался
export function failsShopCheck(reason: ProblemReason) {
  return reason === "CLOSED" || reason === "REFUSED";
}

// Текст для журнала и уведомлений: причина и пояснение доставщика
export function problemText(reason: ProblemReason, note: string | null) {
  return note ? `${PROBLEM_REASONS[reason]}: ${note}` : PROBLEM_REASONS[reason];
}

// ───────────── Маршрут дня доставщика (Д2) ─────────────

type Point = { lat: number; lng: number };

export function distanceKm(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(h));
}

type Stop = { id: string; routeOrder: number | null; deliveryLat: number | null; deliveryLng: number | null };
const pointOf = (s: Stop): Point | null => (s.deliveryLat != null && s.deliveryLng != null ? { lat: s.deliveryLat, lng: s.deliveryLng } : null);

// Кратчайший незамкнутый путь от start через все точки (возвращает порядок индексов).
// До EXACT_MAX точек — точный перебор (Хелд — Карп), больше — «ближайший сосед»,
// затем улучшения 2-opt и перенос точки (or-opt), пока путь укорачивается.
const EXACT_MAX = 11;
export function shortestOrder(points: Point[], start: Point | null): number[] {
  const n = points.length;
  if (n <= 1) return points.map((_, i) => i);
  const d = (a: number, b: number) => distanceKm(points[a], points[b]);
  const s0 = (i: number) => (start ? distanceKm(start, points[i]) : 0);
  if (n <= EXACT_MAX) {
    const full = 1 << n;
    const cost = new Float64Array(full * n).fill(Infinity);
    const prev = new Int8Array(full * n).fill(-1);
    for (let i = 0; i < n; i++) cost[(1 << i) * n + i] = s0(i);
    for (let mask = 1; mask < full; mask++) {
      for (let last = 0; last < n; last++) {
        const c = cost[mask * n + last];
        if (!(mask & (1 << last)) || c === Infinity) continue;
        for (let nx = 0; nx < n; nx++) {
          if (mask & (1 << nx)) continue;
          const m2 = mask | (1 << nx);
          const c2 = c + d(last, nx);
          if (c2 < cost[m2 * n + nx]) [cost[m2 * n + nx], prev[m2 * n + nx]] = [c2, last];
        }
      }
    }
    let mask = full - 1;
    let last = 0;
    for (let i = 1; i < n; i++) if (cost[mask * n + i] < cost[mask * n + last]) last = i;
    const out: number[] = [];
    while (last >= 0) {
      out.push(last);
      const p = prev[mask * n + last];
      mask &= ~(1 << last);
      last = p;
    }
    return out.reverse();
  }
  // ближайший сосед
  const left = new Set(points.map((_, i) => i));
  const order: number[] = [];
  let at: Point | null = start;
  while (left.size) {
    let best = -1;
    let bestD = Infinity;
    for (const i of left) {
      const dd = at ? distanceKm(at, points[i]) : 0;
      if (dd < bestD) [best, bestD] = [i, dd];
    }
    order.push(best);
    left.delete(best);
    at = points[best];
  }
  const len = (o: number[]) => o.reduce((sum, i, k) => sum + (k === 0 ? s0(i) : d(o[k - 1], i)), 0);
  let cur = order;
  let curLen = len(cur);
  for (let round = 0, improved = true; improved && round < 50; round++) {
    improved = false;
    // 2-opt: развернуть отрезок i..j
    for (let i = 0; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        const cand = [...cur.slice(0, i), ...cur.slice(i, j + 1).reverse(), ...cur.slice(j + 1)];
        const l = len(cand);
        if (l < curLen - 1e-9) [cur, curLen, improved] = [cand, l, true];
      }
    }
    // or-opt: перенести одну точку на другое место
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const cand = [...cur];
        const [x] = cand.splice(i, 1);
        cand.splice(j, 0, x);
        const l = len(cand);
        if (l < curLen - 1e-9) [cur, curLen, improved] = [cand, l, true];
      }
    }
  }
  return cur;
}

// Длина пути по точкам (км по прямой). Без координат точки пропускаются.
export function pathKm(stops: Stop[], start: Point | null) {
  let at = start;
  let km = 0;
  for (const p of stops.map(pointOf)) {
    if (!p) continue;
    if (at) km += distanceKm(at, p);
    at = p;
  }
  return km;
}

// Примерно по дорогам: город ≈ прямая × 1,3, средняя скорость 25 км/ч
export const ROAD_FACTOR = 1.3;
export function routeEstimate(stops: Stop[], start: Point | null) {
  const km = pathKm(stops, start) * ROAD_FACTOR;
  return { km, minutes: Math.round((km / 25) * 60) };
}

// Сначала точки, расставленные доставщиком вручную, затем остальные — в порядке
// кратчайшего объезда от последней ручной точки (или от старта). Точки без координат — в конце.
export function planRoute<T extends Stop>(stops: T[], start: Point | null): T[] {
  const manual = stops.filter((s) => s.routeOrder !== null).sort((a, b) => a.routeOrder! - b.routeOrder!);
  const rest = stops.filter((s) => s.routeOrder === null && pointOf(s));
  const noPoint = stops.filter((s) => s.routeOrder === null && !pointOf(s));
  const at = [...manual].reverse().map(pointOf).find((p) => p) ?? start;
  const order = shortestOrder(rest.map((s) => pointOf(s)!), at);
  return [...manual, ...order.map((i) => rest[i]), ...noPoint];
}

// Весь маршрут одной ссылкой: от текущего места доставщика через все точки по порядку
export function yandexRouteUrl(stops: Stop[]) {
  const pts = stops.map(pointOf).filter((p): p is Point => !!p);
  if (pts.length === 0) return null;
  return `https://yandex.ru/maps/?rtext=~${pts.map((p) => `${p.lat},${p.lng}`).join("~")}&rtt=auto`;
}

// «Доставки сегодня»: заказы с датой доставки сегодня — и те, что ещё везут, и уже доставленные
export const TODAY_DELIVERY_STATUSES: OrderStatus[] = ["ACCEPTED", "ASSEMBLING", "READY", "ASSIGNED", "IN_TRANSIT", "DELIVERED", "COMPLETED", "PARTIALLY_ACCEPTED", "NOT_DELIVERED", "DELIVERY_PROBLEM"];
// Из них ещё не доставлены (счётчик на плитке)
export const TODAY_PENDING_STATUSES: OrderStatus[] = ["ACCEPTED", "ASSEMBLING", "READY", "ASSIGNED", "IN_TRANSIT"];
