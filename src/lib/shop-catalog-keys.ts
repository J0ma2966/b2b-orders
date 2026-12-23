// Ключевые слова названия для поиска того же товара у других поставщиков (без базы — тестируется отдельно)
export function nameKeys(name: string) {
  return name
    .toLowerCase()
    .replace(/[«»"'()]/g, " ")
    .split(/[\s,.;:/-]+/)
    .filter((w) => w.length >= 3 && /\p{L}/u.test(w) && !/\d/.test(w))
    .slice(0, 2);
}
