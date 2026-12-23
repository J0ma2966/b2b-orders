// Какие фото принимаем. Кроме JPG, PNG и WEBP — HEIC/HEIF (так снимают iPhone, iPad и многие
// Android-телефоны, такие файлы попадают и на Mac, Windows, Linux) и AVIF. Поставщику ничего
// переводить не нужно: такие фото сами превращаются в JPG — в браузере, а если не вышло там
// (приложение, API, старый браузер), то на сервере.

/** Форматы, которые храним как есть */
export const STORED_TYPES = ["image/jpeg", "image/png", "image/webp"];

const HEIC_TYPES = ["image/heic", "image/heif", "image/heic-sequence", "image/heif-sequence"];
const CONVERT_TYPES = [...HEIC_TYPES, "image/avif"];

/** Для <input accept>: тип и расширение — некоторые системы не знают тип HEIC и смотрят только на расширение */
export const PHOTO_ACCEPT = [...STORED_TYPES, ...CONVERT_TYPES, ".heic", ".heif", ".avif"].join(",");

const ext = (name: string) => name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? "";
// Windows и Linux часто отдают HEIC без типа или как «application/octet-stream»
const unknownType = (type: string) => !type || type === "application/octet-stream";

export function isHeicFile(file: { type: string; name: string }): boolean {
  return HEIC_TYPES.includes(file.type) || (unknownType(file.type) && ["heic", "heif"].includes(ext(file.name)));
}

/** "store" — храним как есть, "convert" — переводим в JPG, null — не фото */
export function photoKind(file: { type: string; name: string }): "store" | "convert" | null {
  if (STORED_TYPES.includes(file.type)) return "store";
  if (CONVERT_TYPES.includes(file.type) || isHeicFile(file)) return "convert";
  if (unknownType(file.type) && ext(file.name) === "avif") return "convert";
  return null;
}
