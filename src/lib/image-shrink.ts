import "server-only";
import sharp from "sharp";
import { fitImage } from "./image-fit";
import type { CheckedImage } from "./storage";

// Страховка на сервере: если фото пришло больше лимита (старая версия приложения, API,
// браузер без canvas), уменьшаем его здесь тем же способом, что и в браузере.
// Не получилось разобрать картинку — оставляем как есть: подпись формата уже проверена.
export async function shrinkImage(image: CheckedImage, maxBytes: number): Promise<CheckedImage> {
  if (image.data.length <= maxBytes) return image;
  try {
    const base = sharp(image.data, { failOn: "none", limitInputPixels: 80_000_000 })
      .rotate() // поворот по EXIF, как в браузере
      .flatten({ background: "#ffffff" });
    const meta = await sharp(image.data, { failOn: "none", limitInputPixels: 80_000_000 }).rotate().metadata();
    const maxSide = Math.max(meta.width ?? 0, meta.height ?? 0) || 4000;
    let last: Buffer | null = null;
    const fit = await fitImage(maxSide, maxBytes, async (side, q) => {
      last = await base
        .clone()
        .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: Math.round(q * 100), mozjpeg: true })
        .toBuffer();
      return last.length;
    });
    const out = last as Buffer | null;
    if (!fit || !out || out.length > maxBytes) return image;
    return { data: out, ext: "jpg" };
  } catch (e) {
    console.error("[image-shrink]", e);
    return image;
  }
}
