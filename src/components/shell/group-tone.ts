// Цвета групп меню поставщика. Полные имена классов — чтобы Tailwind их нашёл.
// soft — светлый фон (плашка активного пункта, кнопка «Назад»), text — текст и значок на нём,
// solid — насыщенный кружок со значком группы, ring — рамка кнопки «Назад».
export type Tone = { soft: string; text: string; solid: string; ring: string; dot: string; border: string };

export const GROUP_TONE: Record<string, Tone> = {
  today: { soft: "bg-violet-100", text: "text-violet-700", solid: "bg-violet-600 text-white", ring: "ring-violet-200", dot: "bg-violet-500", border: "border-violet-200" },
  orders: { soft: "bg-sky-100", text: "text-sky-700", solid: "bg-sky-600 text-white", ring: "ring-sky-200", dot: "bg-sky-500", border: "border-sky-200" },
  stock: { soft: "bg-amber-100", text: "text-amber-800", solid: "bg-amber-500 text-white", ring: "ring-amber-200", dot: "bg-amber-500", border: "border-amber-200" },
  money: { soft: "bg-emerald-100", text: "text-emerald-700", solid: "bg-emerald-600 text-white", ring: "ring-emerald-200", dot: "bg-emerald-500", border: "border-emerald-200" },
  settings: { soft: "bg-slate-200", text: "text-slate-700", solid: "bg-slate-600 text-white", ring: "ring-slate-300", dot: "bg-slate-500", border: "border-slate-200" },
};
