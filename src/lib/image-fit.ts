// Подбор размера и качества фото под лимит в байтах. Общая логика для браузера и сервера:
// сначала пробуем крупную сторону с хорошим качеством, и только если не помещается —
// уменьшаем качество (не ниже MIN_QUALITY), а затем сторону. Так фото остаётся чётким,
// а вес — около лимита (фото товара — 100 КБ).

/** Целевой вес фото товара: быстро грузится при плохом интернете, на карточке и во весь экран выглядит чётко */
export const PRODUCT_PHOTO_BYTES = 100 * 1024;

/** Стороны (по длинной стороне), от крупной к мелкой */
export const FIT_SIDES = [1280, 1080, 960, 800, 640, 480];
const HIGH_QUALITY = 0.82;
const MIN_QUALITY = 0.6;
/** Последний шанс для очень «шумных» снимков: мелкая сторона и пониженное качество */
const LAST_RESORT: [number, number][] = [
  [480, 0.5],
  [400, 0.45],
];

/** encode(сторона, качество 0..1) → размер результата в байтах (сам результат хранит вызывающий) */
export type Encoder = (side: number, quality: number) => Promise<number>;

/** Возвращает [сторона, качество] первого варианта, уложившегося в maxBytes, или null */
export async function fitImage(maxSide: number, maxBytes: number, encode: Encoder): Promise<[number, number] | null> {
  // Сторону больше самого фото не берём: увеличение только добавит вес
  const sides = FIT_SIDES.filter((s) => s < maxSide);
  if (maxSide <= FIT_SIDES[0]) sides.unshift(maxSide);
  for (const side of sides) {
    if ((await encode(side, HIGH_QUALITY)) <= maxBytes) return [side, HIGH_QUALITY];
    if ((await encode(side, MIN_QUALITY)) > maxBytes) continue;
    // Помещается где-то между: два шага деления пополам, берём лучшее подходящее
    let lo = MIN_QUALITY;
    let hi = HIGH_QUALITY;
    for (let i = 0; i < 2; i++) {
      const mid = Math.round(((lo + hi) / 2) * 100) / 100;
      if ((await encode(side, mid)) <= maxBytes) lo = mid;
      else hi = mid;
    }
    // Последним кодировали, возможно, не lo — кодируем его ещё раз, чтобы результат совпал
    await encode(side, lo);
    return [side, lo];
  }
  for (const [side, q] of LAST_RESORT) {
    const s = Math.min(side, maxSide);
    if ((await encode(s, q)) <= maxBytes) return [s, q];
  }
  return null;
}
