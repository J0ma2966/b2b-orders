// Сжатие фото в браузере перед отправкой: снимок с телефона (3–5 МБ) уменьшается до лимита
// (фото товара — около 100 КБ). Поставщику ничего делать не нужно: выбрал любое фото — оно
// само уменьшится. Прозрачность PNG заливается белым, поворот по EXIF учитывается.
// HEIC (iPhone и др.) Chrome, Firefox и Edge сами не открывают — тогда фото читает встроенный
// декодер (heic-to, загружается только при выборе такого файла), Safari открывает сам.
import { fitImage, PRODUCT_PHOTO_BYTES } from "./image-fit";
import { isHeicFile, photoKind } from "./image-types";

export { PRODUCT_PHOTO_BYTES };

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      // ниже — запасной путь через <img> или декодер HEIC
    }
  }
  if (isHeicFile(file)) {
    const { heicTo } = await import("heic-to");
    const bmp = await heicTo({ blob: file, type: "bitmap" });
    return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => {} };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Нужно ли перевести фото в JPG перед отправкой (HEIC, AVIF) */
export function needsConvert(file: File) {
  return photoKind(file) === "convert";
}

/**
 * Возвращает JPG/PNG/WEBP не больше maxBytes (исходный файл, если он уже укладывается и формат обычный).
 * HEIC и AVIF всегда переводятся в JPG. Бросает ошибку, если прочитать или сжать фото не удалось.
 */
export async function compressImage(file: File, maxBytes: number): Promise<File> {
  if (file.size <= maxBytes && !needsConvert(file)) return file;
  const img = await decode(file);
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.imageSmoothingQuality = "high";
    let drawn = 0;
    let last: Blob | null = null;
    const fit = await fitImage(Math.max(img.width, img.height), maxBytes, async (side, q) => {
      if (side !== drawn) {
        const scale = Math.min(1, side / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img.source, 0, 0, canvas.width, canvas.height);
        drawn = side;
      }
      last = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", q));
      return last?.size ?? Infinity;
    });
    const blob = last as Blob | null;
    if (!fit || !blob || blob.size > maxBytes) throw new Error("too large");
    const name = file.name.replace(/\.[^.]*$/, "") || "photo";
    return new File([blob], `${name}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
  } finally {
    img.close();
  }
}
