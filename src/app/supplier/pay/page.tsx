import { PageHeader } from "@/components/ui";
import { ShopPicker } from "@/components/supplier/shop-picker";
import { requireActiveSupplier } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";

// «Принять оплату», шаг 1 из 2: кто платит. Сверху — просрочившие и самые большие долги.
export default async function PayPickPage({ searchParams }: PageProps<"/supplier/pay">) {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  return (
    <>
      <PageHeader title="Принять оплату" subtitle={t("Выберите магазин, который принёс деньги")} />
      <ShopPicker supplierId={ctx.supplier.id} base="/supplier/pay" q={q} debtorsOnly t={t} />
    </>
  );
}
