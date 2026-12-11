export type TerritoryOption = { id: string; name: string; type: string; parentId: string | null };

// Города и районы одной области: сначала города, потом районы, по алфавиту на языке интерфейса
export function sortLocals<T extends TerritoryOption>(list: T[], label: (name: string) => string, locale: string): T[] {
  const rank = (x: TerritoryOption) => (x.type === "CITY" ? 0 : 1);
  return [...list].sort((a, b) => rank(a) - rank(b) || label(a.name).localeCompare(label(b.name), locale));
}
