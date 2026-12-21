import type { TileGroupKey } from "@/app/supplier/tiles";

// Цвет значка плитки — по группе, чтобы группы различались с первого взгляда
export const TILE_TONE: Record<TileGroupKey, { icon: string; dot: string }> = {
  orders: { icon: "bg-sky-100 text-sky-700", dot: "bg-sky-500" },
  stock: { icon: "bg-amber-100 text-amber-700", dot: "bg-amber-500" },
  money: { icon: "bg-emerald-100 text-emerald-700", dot: "bg-emerald-500" },
  people: { icon: "bg-violet-100 text-violet-700", dot: "bg-violet-500" },
  company: { icon: "bg-slate-200 text-slate-700", dot: "bg-slate-500" },
};
