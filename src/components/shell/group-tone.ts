// Цвета групп меню поставщика. Полные имена классов — чтобы Tailwind их нашёл.
// soft — светлый фон (плашка активного пункта, кнопка «Назад»), text — текст и значок на нём,
// solid — насыщенный кружок со значком группы, ring — рамка кнопки «Назад».
export type Tone = { soft: string; text: string; solid: string; ring: string; dot: string; border: string };

// Одна фиолетовая гамма для всех групп (выбор пользователя 2026-12-22): цвет означает только статус —
// красный, жёлтый, зелёный, а не группу меню.
const VIOLET: Tone = { soft: "bg-violet-100", text: "text-violet-700", solid: "bg-violet-600 text-white", ring: "ring-violet-200", dot: "bg-violet-500", border: "border-violet-200" };

export const GROUP_TONE: Record<string, Tone> = {
  today: VIOLET,
  orders: VIOLET,
  stock: VIOLET,
  money: VIOLET,
  settings: VIOLET,
};
