import type { TileGroupKey } from "@/app/supplier/tiles";

// Значки плиток в одной фиолетовой гамме; цветом выделяются только статусы (значки с цифрами)
const VIOLET = { icon: "bg-violet-50 text-violet-700", dot: "bg-violet-500" };
export const TILE_TONE: Record<TileGroupKey, { icon: string; dot: string }> = {
  orders: VIOLET,
  stock: VIOLET,
  money: VIOLET,
  people: VIOLET,
  company: VIOLET,
};
