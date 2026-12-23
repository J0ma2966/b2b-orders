import "server-only";
import sharp from "sharp";

// HEIC/HEIF (iPhone, iPad, многие Android) и AVIF → JPG на сервере. Обычно фото уже перевёл
// браузер, сюда попадают снимки из приложения, через API, логотип и браузеры, где не вышло.
// HEIC читает libheif (WASM, без системных библиотек), AVIF — sharp. Поворот снимка libheif
// применяет сам. Слишком большие картинки не разворачиваем в память: лимит как у sharp.

const MAX_PIXELS = 80_000_000;
const JPEG_QUALITY = 90;

function brand(buf: Buffer) {
  return buf.subarray(4, 8).toString("latin1") === "ftyp" ? buf.subarray(8, 12).toString("latin1").replace("\0", " ").trim() : "";
}

const HEIC_BRANDS = ["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"];

/** "heic" | "avif" по первым байтам файла, иначе null */
export function convertibleKind(buf: Buffer): "heic" | "avif" | null {
  const b = brand(buf);
  if (b === "avif" || b === "avis") return "avif";
  if (HEIC_BRANDS.includes(b)) return "heic";
  return null;
}

export class ConvertError extends Error {}

export async function toJpeg(buf: Buffer): Promise<Buffer> {
  const kind = convertibleKind(buf);
  if (kind === "avif") {
    return sharp(buf, { failOn: "none", limitInputPixels: MAX_PIXELS }).rotate().flatten({ background: "#ffffff" }).jpeg({ quality: JPEG_QUALITY }).toBuffer();
  }
  if (kind !== "heic") throw new ConvertError("not heic/avif");
  const decode = (await import("heic-decode")).default;
  const images = await decode.all({ buffer: buf });
  try {
    const first = images[0];
    if (!first || first.width * first.height > MAX_PIXELS) throw new ConvertError("too large");
    const { width, height, data } = await first.decode();
    return sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { raw: { width, height, channels: 4 } })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: JPEG_QUALITY })
      .toBuffer();
  } finally {
    images.dispose();
  }
}
