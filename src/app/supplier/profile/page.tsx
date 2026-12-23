import { Card, PageHeader } from "@/components/ui";
import { requireSupplier } from "@/lib/auth/current";
import { getTerritoryOptions } from "@/lib/territory";
import { fileUrl } from "@/lib/storage";
import { ProfileForm } from "./form";
import { OrderTermsForm } from "./terms-form";
import { SalesModeForm } from "./sales-mode-form";
import { Tr } from "@/components/ui/tr";
import { TabButtons } from "@/components/ui/tab-buttons";

export default async function SupplierProfilePage({
  searchParams,
}: PageProps<"/supplier/profile">) {
  const sp = await searchParams;
  const part = sp.part === "sales" || sp.part === "terms" ? sp.part : "company";
  const ctx = await requireSupplier(["OWNER", "ADMIN"]);
  const s = ctx.supplier;
  const territories = await getTerritoryOptions();
  const logo = fileUrl(s.logoPath);
  return (
    <>
      <PageHeader
        title="Профиль компании"
        subtitle={
          s.inn
            ? `ИНН ${s.inn} · изменить ИНН может только администратор платформы`
            : "ИНН не указан — его можно добавить ниже"
        }
      />
      {/* Профиль — три коротких экрана вместо одной длинной формы */}
      <div className="max-w-3xl">
        <TabButtons
          testId="profile-tabs"
          active={part}
          tabs={[
            { key: "company", label: "Компания", href: "/supplier/profile" },
            {
              key: "sales",
              label: "Как продаёте",
              href: "/supplier/profile?part=sales",
            },
            {
              key: "terms",
              label: "Условия заказа",
              href: "/supplier/profile?part=terms",
            },
          ]}
        />
      </div>
      {part === "company" && (
        <Card className="max-w-3xl" id="company">
          {logo && (
            <img
              src={logo}
              alt=""
              className="mb-4 size-20 rounded-lg object-cover ring-1 ring-gray-200"
            />
          )}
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
      )}
      {part === "sales" && (
        <Card className="max-w-3xl" id="sales-mode">
          <SalesModeForm defaultValue={s.salesMode} />
        </Card>
      )}
      {part === "terms" && (
        <Card className="max-w-3xl" id="terms">
          <h2 className="mb-1 text-base font-semibold">
            <Tr>Условия заказа</Tr>
          </h2>
          <p className="mb-4 text-sm text-gray-500">
            <Tr>
              Дни доставки и минимальная сумма заказа задаются по районам на
              странице «Районы и дни доставки».
            </Tr>
          </p>
          <OrderTermsForm
            defaults={{
              orderCutoffHour: s.orderCutoffHour?.toString() ?? "",
              creditOverLimitBlock: s.creditOverLimitBlock,
              skipAssembly: s.skipAssembly,
            }}
          />
        </Card>
      )}
    </>
  );
}
