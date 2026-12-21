// Главная плитками (по наброску): группы плиток, каждая плитка ведёт прямо на экран с одной целью.
// До любого места — не больше двух нажатий: плитка → экран → (карточка).
// Модуль без обращений к базе: его читают и сервер (главная), и браузер («Настроить плитки»), и тесты.
import {
  AlertTriangle,
  ArrowDownToLine,
  Banknote,
  Bell,
  BookOpenCheck,
  Building2,
  CalendarDays,
  ChartColumn,
  ClipboardList,
  FileSpreadsheet,
  Gift,
  Handshake,
  HandCoins,
  History,
  Map as MapIcon,
  PackageCheck,
  PackageMinus,
  PackageOpen,
  PackagePlus,
  Percent,
  Repeat2,
  ScrollText,
  ShoppingBasket,
  Store,
  Truck,
  Undo2,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { SalesMode } from "./nav";

export type TileBadge = { tone: "red" | "amber" | "blue" | "green"; n?: number; text?: string };

// Счётчики для значков: дела из «Сделать сейчас» и заказы по шагам
export type TileCounts = {
  placed: number;
  problems: number;
  cancelRequests: number;
  overdueDebts: number;
  ready: number;
  myDeliveries: number;
  replacements: number;
  lowStock: number;
  overdueCommission: number;
  work?: number;
  transit?: number;
};

export type Tile = {
  href: string;
  label: string;
  icon: LucideIcon;
  // Только при этом ответе на «Как вы продаёте?» (null — не ответил: показываем)
  modes?: SalesMode[];
  badge?: (c: TileCounts) => TileBadge | undefined;
  // Новая плитка: зелёный ярлык «новое» до NEW_UNTIL
  fresh?: boolean;
};

export type TileGroupKey = "orders" | "stock" | "money" | "people" | "company";
export type TileGroup = { key: TileGroupKey; label: string; tiles: Tile[] };

const red = (n: number): TileBadge | undefined => (n > 0 ? { tone: "red", n } : undefined);
const amber = (n: number): TileBadge | undefined => (n > 0 ? { tone: "amber", n } : undefined);
const blue = (n = 0): TileBadge | undefined => (n > 0 ? { tone: "blue", n } : undefined);

export const NEW_UNTIL = new Date("2027-02-01T00:00:00+05:00");

export const TILE_GROUPS: TileGroup[] = [
  {
    key: "orders",
    label: "Заказы и доставка",
    tiles: [
      { href: "/supplier/orders?status=new", label: "Новые заказы", icon: ShoppingBasket, badge: (c) => red(c.placed) },
      { href: "/supplier/orders?status=work", label: "В сборке", icon: PackageOpen, badge: (c) => blue(c.work) },
      { href: "/supplier/orders?status=ready", label: "Готовы к отправке", icon: PackageCheck, badge: (c) => amber(c.ready) },
      { href: "/supplier/orders?status=transit", label: "В пути", icon: Truck, badge: (c) => blue(c.transit) },
      { href: "/supplier/orders?status=problems", label: "Проблемы", icon: AlertTriangle, badge: (c) => red(c.problems + c.cancelRequests) },
      { href: "/supplier/delivery", label: "Мои доставки", icon: Truck, modes: ["SELF"], badge: (c) => blue(c.myDeliveries) },
      { href: "/supplier/replacements?status=NEW", label: "Замены", icon: Repeat2, badge: (c) => amber(c.replacements) },
      { href: "/supplier/orders?status=all", label: "Все заказы", icon: ClipboardList },
    ],
  },
  {
    key: "stock",
    label: "Товары и склад",
    tiles: [
      { href: "/supplier/catalog", label: "Товары", icon: PackageCheck },
      { href: "/supplier/income", label: "Приход товара", icon: ArrowDownToLine, fresh: true },
      { href: "/supplier/catalog?stock=low", label: "Заканчиваются", icon: PackageMinus, badge: (c) => amber(c.lowStock) },
      { href: "/supplier/catalog/new", label: "Новый товар", icon: PackagePlus },
      { href: "/supplier/returned", label: "Возвраты", icon: Undo2 },
      { href: "/supplier/bonuses", label: "Акции и бонусы", icon: Gift },
      { href: "/supplier/catalog/import", label: "Загрузка из Excel", icon: FileSpreadsheet },
    ],
  },
  {
    key: "money",
    label: "Деньги",
    tiles: [
      { href: "/supplier/shops?status=debt", label: "Долги магазинов", icon: Wallet, badge: (c) => red(c.overdueDebts) },
      { href: "/supplier/pay", label: "Принять оплату", icon: HandCoins, fresh: true },
      { href: "/supplier/cash", label: "Касса доставщиков", icon: Banknote, modes: ["COURIERS", "DEALERS"] },
      { href: "/supplier/act", label: "Акт сверки", icon: BookOpenCheck, fresh: true },
      { href: "/supplier/reports", label: "Продажи", icon: ChartColumn },
      { href: "/supplier/reports/couriers", label: "Отчёт по доставщикам", icon: Truck, modes: ["COURIERS", "DEALERS"] },
      { href: "/supplier/reports/shops", label: "Отчёт по магазинам", icon: Store },
      { href: "/supplier/reports/products", label: "Отчёт по товарам", icon: PackageCheck },
      { href: "/supplier/money", label: "Все деньги", icon: ScrollText },
      { href: "/supplier/commission", label: "Комиссия", icon: Percent, badge: (c) => red(c.overdueCommission) },
    ],
  },
  {
    key: "people",
    label: "Магазины и люди",
    tiles: [
      { href: "/supplier/shops", label: "Магазины", icon: Store },
      { href: "/supplier/team", label: "Сотрудники", icon: Users },
      { href: "/supplier/dealers", label: "Дилеры", icon: Handshake, modes: ["DEALERS"] },
      { href: "/supplier/territory", label: "Районы и дни", icon: CalendarDays },
      { href: "/supplier/map", label: "Карта", icon: MapIcon },
    ],
  },
  {
    key: "company",
    label: "Компания",
    tiles: [
      { href: "/supplier/profile", label: "Профиль компании", icon: Building2 },
      { href: "/supplier/audit", label: "Журнал действий", icon: History },
      { href: "/account", label: "Мой профиль", icon: UserRound },
      { href: "/notifications", label: "Уведомления", icon: Bell },
    ],
  },
];

// Плитки с учётом ответа «Как вы продаёте?»
export function tileGroups(mode: SalesMode | null | undefined, hidden: string[] = []): TileGroup[] {
  return TILE_GROUPS.map((g) => ({
    ...g,
    tiles: g.tiles.filter((t) => !hidden.includes(t.href) && (!t.modes || (mode ? t.modes.includes(mode) : !t.modes.every((m) => m === "DEALERS")))),
  })).filter((g) => g.tiles.length > 0);
}

export const ALL_TILES = TILE_GROUPS.flatMap((g) => g.tiles);

export function tileBadge(tile: Tile, c: TileCounts, now = new Date()): TileBadge | undefined {
  return tile.badge?.(c) ?? (tile.fresh && now < NEW_UNTIL ? { tone: "green", text: "новое" } : undefined);
}

// Значки всех плиток: href → значок (без пустых)
export function tileBadges(c: TileCounts, now = new Date()): Record<string, TileBadge> {
  const out: Record<string, TileBadge> = {};
  for (const tile of ALL_TILES) {
    const b = tileBadge(tile, c, now);
    if (b) out[tile.href] = b;
  }
  return out;
}
