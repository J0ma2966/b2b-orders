// Главная плитками (по наброску): группы плиток, каждая плитка ведёт прямо на экран с одной целью.
// До любого места — не больше двух нажатий: плитка → экран → (карточка).
// Модуль без обращений к базе: его читают и сервер (главная), и браузер («Настроить плитки»), и тесты.
import {
  ArrowDownToLine,
  Banknote,
  Bike,
  BookOpenCheck,
  Building2,
  Calculator,
  CalendarDays,
  ChartColumn,
  FileSpreadsheet,
  FolderOpen,
  Gift,
  HandCoins,
  Handshake,
  Map as MapIcon,
  MessageSquareReply,
  PackageOpen,
  Repeat2,
  ScrollText,
  ShoppingBasket,
  Store,
  Truck,
  Undo2,
  Users,
  Wallet,
  Warehouse,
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
  today?: number;
  newShops?: number;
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

// Список и порядок — как на утверждённом наброске (5 групп)
export const TILE_GROUPS: TileGroup[] = [
  {
    key: "orders",
    label: "Заказы и доставка",
    tiles: [
      { href: "/supplier/orders?status=new", label: "Новые заказы", icon: ShoppingBasket, badge: (c) => red(c.placed) },
      { href: "/supplier/orders?status=work", label: "В сборке", icon: PackageOpen, badge: (c) => blue(c.work) },
      { href: "/supplier/orders?status=today", label: "Доставки сегодня", icon: Truck, modes: ["COURIERS", "DEALERS"], badge: (c) => blue(c.today) },
      // Поставщик развозит сам: вместо доставок по доставщикам — свои
      { href: "/supplier/delivery", label: "Мои доставки", icon: Truck, modes: ["SELF"], badge: (c) => blue(c.myDeliveries) },
      { href: "/supplier/orders?status=problems", label: "Ответы магазинов", icon: MessageSquareReply, badge: (c) => red(c.problems + c.cancelRequests) },
      { href: "/supplier/replacements?status=NEW", label: "Замены", icon: Repeat2, badge: (c) => amber(c.replacements) },
    ],
  },
  {
    key: "stock",
    label: "Товары и склад",
    tiles: [
      { href: "/supplier/catalog", label: "Каталог", icon: FolderOpen },
      { href: "/supplier/catalog?stock=all", label: "Остатки", icon: Warehouse, badge: (c) => amber(c.lowStock) },
      { href: "/supplier/income", label: "Приход товара", icon: ArrowDownToLine },
      { href: "/supplier/returned", label: "Возвраты", icon: Undo2 },
      { href: "/supplier/bonuses", label: "Акции и бонусы", icon: Gift },
      { href: "/supplier/catalog/import", label: "Импорт Excel", icon: FileSpreadsheet },
    ],
  },
  {
    key: "money",
    label: "Деньги",
    tiles: [
      { href: "/supplier/shops?status=debt", label: "Долги магазинов", icon: Wallet, badge: (c) => red(c.overdueDebts) },
      { href: "/supplier/pay", label: "Принять оплату", icon: HandCoins },
      { href: "/supplier/cash", label: "Касса доставщиков", icon: Banknote, modes: ["COURIERS", "DEALERS"] },
      { href: "/supplier/act", label: "Акт сверки", icon: BookOpenCheck, fresh: true },
      { href: "/supplier/reports", label: "Отчёты", icon: ChartColumn },
      { href: "/supplier/commission", label: "Комиссия", icon: Calculator, badge: (c) => red(c.overdueCommission) },
    ],
  },
  {
    key: "people",
    label: "Магазины и люди",
    tiles: [
      { href: "/supplier/shops", label: "Магазины", icon: Store, badge: (c) => blue(c.newShops) },
      { href: "/supplier/team?only=couriers", label: "Доставщики", icon: Bike, modes: ["COURIERS", "DEALERS"] },
      { href: "/supplier/dealers", label: "Дилеры районов", icon: Handshake, modes: ["DEALERS"] },
      { href: "/supplier/territory", label: "Районы и дни", icon: CalendarDays },
      { href: "/supplier/map", label: "Карта", icon: MapIcon },
    ],
  },
  {
    key: "company",
    label: "Компания",
    tiles: [
      { href: "/supplier/profile", label: "Профиль", icon: Building2 },
      { href: "/supplier/team", label: "Сотрудники", icon: Users },
      { href: "/supplier/audit", label: "Журнал действий", icon: ScrollText },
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
