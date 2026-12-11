export type TerritoryOption = { id: string; name: string; type: string; parentId: string | null };

// Города и районы одной области: сначала города, потом районы, по алфавиту на языке интерфейса.
// Сравнение без localeCompare: у сервера (Node) и браузера разные правила сортировки для узбекского,
// и порядок пунктов расходился бы при гидратации
const sortKey = (s: string) => s.toLowerCase().replace(/[ʻʼ'’`]/g, "").normalize("NFD").replace(/\u0308/g, "").normalize("NFC"); // ё как е

export function sortLocals<T extends TerritoryOption>(list: T[], label: (name: string) => string): T[] {
  const rank = (x: TerritoryOption) => (x.type === "CITY" ? 0 : 1);
  return [...list].sort((a, b) => {
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    const ka = sortKey(label(a.name));
    const kb = sortKey(label(b.name));
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}
