// Цвет доставщика в расписании (по порядку в команде)
const TONES = [
  "bg-violet-100 text-violet-900",
  "bg-emerald-100 text-emerald-900",
  "bg-sky-100 text-sky-900",
  "bg-amber-100 text-amber-900",
  "bg-pink-100 text-pink-900",
  "bg-teal-100 text-teal-900",
  "bg-orange-100 text-orange-900",
];
export const courierTone = (i: number) => TONES[i % TONES.length];
