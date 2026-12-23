import { Card, PageHeader } from "@/components/ui";
import { requireSupplier } from "@/lib/auth/current";
import { getTerritoryOptions } from "@/lib/territory";
import { fileUrl } from "@/lib/storage";
import { ProfileForm } from "./form";
import { OrderTermsForm } from "./terms-form";
import { SalesModeForm } from "./sales-mode-form";
import { Tr } from "@/components/ui/tr";

export default async function SupplierProfilePage() {
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const s = ctx.supplier;
  const territories = await getTerritoryOptions();
  const logo = fileUrl(s.logoPath);
  return (
    <>
      <PageHeader title="Профиль компании" subtitle={s.inn ? `ИНН ${s.inn} · изменить ИНН может только администратор платформы` : "ИНН не указан — его можно добавить ниже"} />
      {/* Форма длинная — сразу видно, какие в ней части, и можно перейти к нужной */}
      <nav className="mb-4 grid max-w-3xl grid-cols-3 gap-2" data-testid="profile-jump">
        {[
          ["#company", "Компания"],
          ["#sales-mode", "Как продаёте"],
          ["#terms", "Условия заказа"],
        ].map(([href, label]) => (
          <a key={href} href={href} className="flex min-h-12 items-center justify-center rounded-xl bg-surface px-1 text-center text-sm leading-tight font-semibold text-gray-800 ring-1 ring-gray-300">
            <Tr>{label}</Tr>
          </a>
        ))}
      </nav>
      <Card className="max-w-3xl scroll-mt-24" id="company">
        {logo && <img src={logo} alt="" className="mb-4 size-20 rounded-lg object-cover ring-1 ring-gray-200" />}
        <ProfileForm
          territories={territories}
          defaults={{
            legalName: s.legalName,
            displayName: s.displayName,
            inn: s.inn ?? "",
            legalAddress: s.legalAddress,
            companyPhone: s.phone,
            email: s.email,
            website: s.website ?? "",
            contactPerson: s.contactPerson,
            description: s.description ?? "",
            officeTerritoryId: s.officeTerritoryId ?? "",
            officeAddress: s.officeAddress,
            officeLat: s.officeLat?.toString() ?? "",
            officeLng: s.officeLng?.toString() ?? "",
          }}
        />
      </Card>
      <Card className="mt-6 max-w-3xl scroll-mt-24" id="sales-mode">
        <SalesModeForm defaultValue={s.salesMode} />
      </Card>
      <Card className="mt-6 max-w-3xl scroll-mt-24" id="terms">
        <h2 className="mb-1 text-base font-semibold"><Tr>Условия заказа</Tr></h2>
        <p className="mb-4 text-sm text-gray-500"><Tr>Дни доставки и минимальная сумма заказа задаются по районам на странице «Районы и дни доставки».</Tr></p>
        <OrderTermsForm
          defaults={{
            orderCutoffHour: s.orderCutoffHour?.toString() ?? "",
            creditOverLimitBlock: s.creditOverLimitBlock,
            skipAssembly: s.skipAssembly,
          }}
        />
      </Card>
    </>
  );
}
