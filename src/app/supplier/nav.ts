import type { NavItem } from "@/components/shell/nav-links";

// Кабинет поставщика: 5 групп, одинаковых на телефоне (нижняя панель) и компьютере (меню слева).
// У каждой группы свой цвет: им окрашены значок группы, путь «Где я» и кнопка «Назад».
// Порядок групп — по делам владельца: что сегодня, заказы, склад, деньги, настройки.

export type SalesMode = "SELF" | "COURIERS" | "DEALERS";
export type GroupKey = "today" | "orders" | "stock" | "money" | "settings";

export type NavGroup = {
  key: GroupKey;
  label: string;
  // Подпись в нижней панели телефона (коротко, чтобы помещалась и по-узбекски)
  short: string;
  icon: string;
  // Куда ведёт группа: кнопка в нижней панели и заголовок группы в меню слева
  href: string;
  items: NavItem[];
};

export const SUPPLIER_GROUPS: NavGroup[] = [
  {
    key: "today",
    label: "Главная",
    short: "Главная",
    icon: "🏠",
    href: "/supplier",
    items: [{ href: "/supplier", label: "Главная", icon: "📊" }],
  },
  {
    key: "orders",
    label: "Заказы и доставка",
    short: "Заказы",
    icon: "📋",
    href: "/supplier/orders",
    items: [
      { href: "/supplier/orders", label: "Заказы", icon: "📋" },
      { href: "/supplier/delivery", label: "Мои доставки", icon: "🚚" },
      { href: "/supplier/replacements", label: "Замены", icon: "🔁" },
      { href: "/supplier/territory", label: "Районы и дни доставки", tile: "Районы и дни", icon: "📅" },
      { href: "/supplier/map", label: "Карта", icon: "🗺️" },
    ],
  },
  {
    key: "stock",
    label: "Товары и склад",
    short: "Склад",
    icon: "🏬",
    href: "/supplier/catalog",
    items: [
      // Остатки показаны в общем списке товаров; страницы единиц склада — внутри «Товаров»
      { href: "/supplier/catalog", label: "Товары", icon: "📦", also: ["/supplier/stock"] },
      { href: "/supplier/income", label: "Приход", icon: "📥" },
      { href: "/supplier/bonuses", label: "Акции и бонусы", icon: "🎁" },
      { href: "/supplier/returned", label: "Возвращённые товары", tile: "Возвраты", icon: "↩️" },
    ],
  },
  {
    key: "money",
    label: "Магазины и деньги",
    short: "Деньги",
    icon: "💰",
    href: "/supplier/money",
    items: [
      { href: "/supplier/money", label: "Деньги и долги", tile: "Деньги", icon: "💰" },
      { href: "/supplier/pay", label: "Принять оплату", icon: "💵" },
      { href: "/supplier/act", label: "Акт сверки", icon: "🧾" },
      // Только у завода с дилерами («Как вы продаёте?» → «Через дилеров»)
      { href: "/supplier/dealers", label: "Дилеры", icon: "🤝" },
      { href: "/supplier/shops", label: "Магазины и долги", tile: "Магазины", icon: "🏪" },
      { href: "/supplier/cash", label: "Касса доставщиков", tile: "Касса", icon: "💵" },
      { href: "/supplier/reports", label: "Продажи за период", tile: "Продажи", icon: "📈" },
      { href: "/supplier/reports/couriers", label: "Кто сколько доставил", icon: "🚚" },
      { href: "/supplier/reports/shops", label: "Кто сколько купил", icon: "🏪" },
      { href: "/supplier/reports/products", label: "Что лучше продаётся", icon: "📦" },
      { href: "/supplier/commission", label: "Комиссия платформы", tile: "Комиссия", icon: "🧮" },
    ],
  },
  {
    key: "settings",
    label: "Ещё",
    short: "Ещё",
    icon: "⚙️",
    href: "/supplier/more",
    items: [
      { href: "/supplier/profile", label: "Профиль компании", icon: "🏢" },
      { href: "/supplier/team", label: "Сотрудники и доставщики", tile: "Сотрудники", icon: "👥" },
      { href: "/supplier/audit", label: "Журнал действий", icon: "🧾" },
      { href: "/account", label: "Мой профиль", icon: "👤" },
      { href: "/notifications", label: "Уведомления", icon: "🔔" },
    ],
  },
];

// Ответ на «Как вы продаёте?» прячет разделы, которые не нужны. null — не ответил: видно всё.
// Скрытый раздел по-прежнему открывается по ссылке (уведомление, закладка), его просто нет в меню.
const HIDDEN: Record<SalesMode, string[]> = {
  // Развозит сам: доставщиков нет — нет и их кассы
  SELF: ["/supplier/cash", "/supplier/dealers", "/supplier/reports/couriers"],
  // Развозят доставщики (или дилеры): «Мои доставки» — режим, когда владелец развозит сам
  COURIERS: ["/supplier/delivery", "/supplier/dealers"],
  DEALERS: ["/supplier/delivery"],
};

export function supplierGroups(mode: SalesMode | null | undefined): NavGroup[] {
  // Дилеры — только когда выбран ответ «Через дилеров»
  const hidden = mode ? HIDDEN[mode] : ["/supplier/dealers"];
  return SUPPLIER_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !hidden.includes(i.href)) }));
}

// Все разделы одним списком (счётчики, старые места)
export const SUPPLIER_NAV: NavItem[] = SUPPLIER_GROUPS.flatMap((g) => g.items);

// Нижняя панель телефона: 5 кнопок — те же группы
// Нижняя панель телефона — как на наброске: Главная / Заказы / Магазины / Склад / Ещё
const TAB_ORDER: GroupKey[] = ["today", "orders", "money", "stock", "settings"];
const TAB_LABEL: Partial<Record<GroupKey, { label: string; href?: string; icon?: string }>> = {
  money: { label: "Магазины", href: "/supplier/shops", icon: "🏪" },
  settings: { label: "Ещё", icon: "☰" },
};
export function supplierTabs(groups: NavGroup[]): NavItem[] {
  return TAB_ORDER.map((k) => groups.find((g) => g.key === k)!).filter(Boolean).map((g) => ({
    ...g,
    short: TAB_LABEL[g.key]?.label ?? g.short,
    href: TAB_LABEL[g.key]?.href ?? g.href,
    icon: TAB_LABEL[g.key]?.icon ?? g.icon,
  })).map((g) => ({
    href: g.href,
    label: g.short,
    icon: g.icon,
    tone: g.key,
    // Кнопка группы подсвечена в любом её разделе
    also: g.key === "today" ? [] : g.items.flatMap((i) => [i.href, ...(i.also ?? [])]),
  }));
}
export const SUPPLIER_MOBILE_NAV = supplierTabs(SUPPLIER_GROUPS);

// ---- «Где я»: группа, раздел и путь к текущей странице ----

// Страницы глубже раздела: шаблон пути → название
const DEEP: [RegExp, string][] = [
  [/^\/supplier\/orders\/[^/]+$/, "Заказ"],
  [/^\/supplier\/shops\/[^/]+$/, "Магазин"],
  [/^\/supplier\/catalog\/new$/, "Новый товар"],
  [/^\/supplier\/catalog\/categories$/, "Категории"],
  [/^\/supplier\/catalog\/import$/, "Загрузка из Excel"],
  [/^\/supplier\/catalog\/[^/]+$/, "Товар"],
  [/^\/supplier\/stock\/[^/]+$/, "Товар на складе"],
  [/^\/supplier\/team\/[^/]+$/, "Сотрудник"],
  [/^\/supplier\/dealers\/[^/]+$/, "Дилер"],
  [/^\/supplier\/pay\/[^/]+$/, "Магазин"],
  [/^\/supplier\/replacements\/[^/]+$/, "Замена"],
  [/^\/supplier\/territory\/couriers$/, "Доставщики по районам"],
  [/^\/supplier\/territory\/days$/, "Дни доставки"],
  [/^\/supplier\/territory\/min-order$/, "Минимальная сумма заказа"],
];

export type Crumb = { label: string; href: string };
export type Where = { group: NavGroup; section: NavItem | null; crumbs: Crumb[]; back: string | null };

function sectionOf(pathname: string) {
  let best: { group: NavGroup; item: NavItem } | null = null;
  for (const group of SUPPLIER_GROUPS) {
    for (const item of group.items) {
      const under = (href: string) => pathname === href || pathname.startsWith(href + "/");
      const hit = item.href === "/supplier" ? pathname === "/supplier" : under(item.href) || (item.also ?? []).some(under);
      if (hit && (!best || item.href.length > best.item.href.length)) best = { group, item };
    }
  }
  return best;
}

// Путь «Главная › Группа › Раздел › Страница» и куда ведёт «Назад» (на шаг вверх по пути).
// На главной «Назад» нет: это начало кабинета.
export function supplierWhere(pathname: string): Where | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  const hit = sectionOf(path);
  // Страница группы без своего пункта в меню («Настройки» — /supplier/more)
  const hub = !hit ? SUPPLIER_GROUPS.find((g) => g.href === path) : undefined;
  if (hub) return { group: hub, section: null, crumbs: [{ label: "Главная", href: "/supplier" }, { label: hub.label, href: hub.href }], back: "/supplier" };
  if (!hit) return null;
  const { group, item } = hit;
  if (group.key === "today") return { group, section: item, crumbs: [], back: null };
  const crumbs: Crumb[] = [
    { label: "Главная", href: "/supplier" },
    { label: group.label, href: group.href },
  ];
  // Раздел, совпадающий с группой по смыслу («Настройки» → «Все настройки»), второй раз не пишем
  if (item.href !== group.href) crumbs.push({ label: item.label, href: item.href });
  const deep = path !== item.href ? DEEP.find(([re]) => re.test(path)) : undefined;
  if (path !== item.href) crumbs.push({ label: deep?.[1] ?? item.label, href: path });
  // Из раздела — на главную (а не в соседний раздел группы), со страницы внутри раздела — в раздел
  const back = path === item.href ? "/supplier" : (crumbs[crumbs.length - 2]?.href ?? "/supplier");
  return { group, section: item, crumbs, back };
}
