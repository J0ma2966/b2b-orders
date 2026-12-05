import { db } from "@/lib/db";
import { saveImage } from "@/lib/storage";
import { saveSupplierProfile } from "@/lib/supplier-settings";
import { supplierAuth } from "@/lib/api/auth";
import { ApiError, api, json, readFields, tOf } from "@/lib/api/http";
import { profileView } from "@/lib/api/supplier-more";

// Новый логотип компании: multipart/form-data с файлом в поле logo (JPEG, PNG или WebP)
export const PUT = api(async (req) => {
  const ctx = await supplierAuth(req, { allowInactive: true });
  const { files } = await readFields(req);
  const logo = files("logo")[0];
  if (!logo) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { logo: ["Выберите файл"] });
  const logoPath = await saveImage(logo, "logos");
  const s = ctx.supplier;
  await saveSupplierProfile(
    { role: ctx.membership.role, supplier: s },
    {
      displayName: s.displayName, legalName: s.legalName, legalAddress: s.legalAddress, phone: s.phone, extraPhones: s.extraPhones,
      email: s.email, website: s.website, contactPerson: s.contactPerson, description: s.description,
      officeTerritoryId: s.officeTerritoryId ?? "", officeAddress: s.officeAddress, officeLat: s.officeLat ?? 0, officeLng: s.officeLng ?? 0,
      logoPath,
    },
  );
  const after = await db.supplier.findUniqueOrThrow({ where: { id: s.id } });
  return json({ profile: await profileView(ctx, after, tOf(req)) });
});
