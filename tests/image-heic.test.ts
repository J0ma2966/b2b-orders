import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { PHOTO_ACCEPT, isHeicFile, photoKind } from "@/lib/image-types";
import { convertibleKind } from "@/lib/image-convert";
import { checkImage, UploadError } from "@/lib/storage";
import { shrinkImage } from "@/lib/image-shrink";
import { PRODUCT_PHOTO_BYTES } from "@/lib/image-fit";

const heic = () => readFile(path.join(import.meta.dirname, "fixtures/iphone.heic"));

describe("фото HEIC и AVIF с любых устройств", () => {
  it("распознаём HEIC по типу и по расширению (Windows/Linux не знают тип)", () => {
    expect(photoKind({ type: "image/jpeg", name: "a.jpg" })).toBe("store");
    expect(photoKind({ type: "image/heic", name: "IMG_1.HEIC" })).toBe("convert");
    expect(photoKind({ type: "image/heif", name: "x" })).toBe("convert");
    expect(photoKind({ type: "", name: "IMG_1.HEIC" })).toBe("convert");
    expect(photoKind({ type: "application/octet-stream", name: "photo.heif" })).toBe("convert");
    expect(photoKind({ type: "image/avif", name: "a.avif" })).toBe("convert");
    expect(photoKind({ type: "", name: "a.txt" })).toBeNull();
    expect(photoKind({ type: "image/gif", name: "a.gif" })).toBeNull();
    expect(isHeicFile({ type: "", name: "a.heic" })).toBe(true);
    expect(isHeicFile({ type: "image/avif", name: "a.avif" })).toBe(false);
    expect(PHOTO_ACCEPT).toContain(".heic");
  });

  it("сервер переводит HEIC в JPG, а фото товара сжимает до 100 КБ", async () => {
    const data = await heic();
    expect(convertibleKind(data)).toBe("heic");
    for (const type of ["image/heic", ""]) {
      const img = await checkImage(new File([data], "IMG_0001.HEIC", { type }));
      expect(img.ext).toBe("jpg");
      const meta = await sharp(img.data).metadata();
      expect(meta.format).toBe("jpeg");
      expect([meta.width, meta.height]).toEqual([1440, 960]);
      const product = await shrinkImage(img, PRODUCT_PHOTO_BYTES);
      expect(product.data.length).toBeLessThanOrEqual(PRODUCT_PHOTO_BYTES);
    }
  }, 60_000);

  it("сервер переводит AVIF в JPG", async () => {
    const data = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#3366ff" } }).avif().toBuffer();
    expect(convertibleKind(data)).toBe("avif");
    const img = await checkImage(new File([data], "a.avif", { type: "image/avif" }));
    expect(img.ext).toBe("jpg");
    expect((await sharp(img.data).metadata()).format).toBe("jpeg");
  }, 60_000);

  it("файл с расширением .heic, но не HEIC внутри — отклоняем", async () => {
    const fake = new File([Buffer.from("not an image at all, just text")], "x.heic", { type: "image/heic" });
    await expect(checkImage(fake)).rejects.toBeInstanceOf(UploadError);
    const jpgInside = await sharp({ create: { width: 10, height: 10, channels: 3, background: "#fff" } }).jpeg().toBuffer();
    await expect(checkImage(new File([jpgInside], "x.heic", { type: "" }))).rejects.toBeInstanceOf(UploadError);
  });
});
