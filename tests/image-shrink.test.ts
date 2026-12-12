import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { fitImage, PRODUCT_PHOTO_BYTES } from "@/lib/image-fit";
import { shrinkImage } from "@/lib/image-shrink";

// Фото «как с телефона»: 4000×3000, плавный градиент + шум (шум плохо сжимается — худший случай)
async function phonePhoto(width = 4000, height = 3000, noise = 40) {
  const raw = Buffer.alloc(width * height * 3);
  let seed = 7;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const n = (seed % (noise * 2 + 1)) - noise;
      const i = (y * width + x) * 3;
      raw[i] = Math.max(0, Math.min(255, (x * 255) / width + n));
      raw[i + 1] = Math.max(0, Math.min(255, (y * 255) / height + n));
      raw[i + 2] = Math.max(0, Math.min(255, 128 + n));
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } }).jpeg({ quality: 92 }).toBuffer();
}

describe("сжатие фото товара до ~100 КБ", () => {
  it("лимит — 100 КБ", () => {
    expect(PRODUCT_PHOTO_BYTES).toBe(100 * 1024);
  });

  it("подбор: крупная сторона с хорошим качеством, если помещается", async () => {
    expect(await fitImage(4000, 100, async (side, q) => side * q * 0.09)).toEqual([1280, 0.82]); // 94 ≤ 100
    // 1280×0.82 = 105 > 100, а 1280×0.6 влезает: та же сторона, качество между 0.6 и 0.82
    expect(await fitImage(4000, 100, async (side, q) => side * q * 0.1)).toEqual([1280, 0.76]);
  });

  it("подбор: качество понижается не ниже 0.6, иначе меньше сторона", async () => {
    const fit = await fitImage(4000, 100, async (side, q) => side * q * 0.15);
    // 1280: 0.6→115 не влезает; 1080: 0.6→97 влезает, 0.82→133 нет → между 0.6 и 0.82
    expect(fit?.[0]).toBe(1080);
    expect(fit?.[1]).toBeGreaterThanOrEqual(0.6);
    expect(fit?.[1]).toBeLessThan(0.82);
  });

  it("подбор: маленькое фото не увеличивается", async () => {
    const sides: number[] = [];
    await fitImage(700, 100, async (side) => (sides.push(side), 1));
    expect(sides[0]).toBe(700);
  });

  it("большой снимок с телефона уменьшается сервером до ≤100 КБ и остаётся чётким", async () => {
    const data = await phonePhoto();
    expect(data.length).toBeGreaterThan(1024 * 1024);
    const out = await shrinkImage({ data, ext: "jpg" }, PRODUCT_PHOTO_BYTES);
    expect(out.ext).toBe("jpg");
    expect(out.data.length).toBeLessThanOrEqual(PRODUCT_PHOTO_BYTES);
    const meta = await sharp(out.data).metadata();
    expect(Math.max(meta.width!, meta.height!)).toBeGreaterThanOrEqual(640);
  }, 60_000);

  it("PNG с прозрачностью — на белом фоне, в JPEG", async () => {
    const data = await sharp({ create: { width: 3000, height: 3000, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: await phonePhoto(1500, 1500), top: 750, left: 750 }])
      .png()
      .toBuffer();
    const out = await shrinkImage({ data, ext: "png" }, PRODUCT_PHOTO_BYTES);
    expect(out.ext).toBe("jpg");
    expect(out.data.length).toBeLessThanOrEqual(PRODUCT_PHOTO_BYTES);
    const { data: px } = await sharp(out.data).extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
    expect(px[0]).toBeGreaterThan(240);
  }, 60_000);

  it("фото меньше лимита не трогаем", async () => {
    const data = await sharp({ create: { width: 200, height: 200, channels: 3, background: "#3366ff" } }).jpeg().toBuffer();
    const out = await shrinkImage({ data, ext: "jpg" }, PRODUCT_PHOTO_BYTES);
    expect(out.data).toBe(data);
  });

  it("битый файл не ломает сохранение", async () => {
    const data = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200_000, 1)]);
    const out = await shrinkImage({ data, ext: "jpg" }, PRODUCT_PHOTO_BYTES);
    expect(out.data).toBe(data);
  });
});
