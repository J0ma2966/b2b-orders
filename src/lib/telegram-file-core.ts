// Сайт внутри Telegram: файлы присылает бот. Чистые функции — без базы и сети.

// Ссылка «Скачать в Excel» → вид выгрузки. Только наш путь /api/export/{scope}/{kind}.
export function exportPathParts(href: string): { scope: string; kind: string; params: URLSearchParams } | null {
  if (typeof href !== "string" || !href.startsWith("/") || href.startsWith("//") || href.includes("\\")) return null;
  let url: URL;
  try {
    url = new URL(href, "http://x");
  } catch {
    return null;
  }
  const m = /^\/api\/export\/([a-z]+)\/([a-z]+(?:-[a-z]+)?)$/.exec(url.pathname);
  if (!m) return null;
  return { scope: m[1], kind: m[2], params: url.searchParams };
}

// Имя файла документа: буквы, цифры, «-», «_», пробел; без пути и точек в начале
export function sanitizeDocName(name: string) {
  const clean = String(name ?? "")
    .replace(/[^\p{L}\p{N} _.-]+/gu, "-")
    .replace(/^[.\s-]+/, "")
    .trim()
    .slice(0, 80);
  return clean || "document";
}
