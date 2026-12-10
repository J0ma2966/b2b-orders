import Link from "next/link";
import { fileUrl } from "@/lib/storage-url";
import { Tr } from "@/components/ui/tr";

// Плитка поставщика на витрине магазина
// delivery — уже переведённая строка дней доставки в район магазина
export function SupplierCard({ s, delivery, minOrder }: { s: { id: string; displayName: string; description: string | null; logoPath: string | null }; delivery?: string; minOrder?: string }) {
  const logo = fileUrl(s.logoPath);
  return (
    <Link href={`/shop/suppliers/${s.id}`} className="group flex items-center gap-4 rounded-2xl bg-surface p-4 ring-1 ring-black/5 hover:ring-brand-500">
      {logo ? (
        <img src={logo} alt="" className="size-16 shrink-0 rounded-xl object-cover" />
      ) : (
        <div className="grid size-16 shrink-0 place-items-center rounded-xl bg-brand-600 font-display text-2xl font-semibold text-on-brand" aria-hidden>
          {s.displayName.replace(/^(ООО|ИП|ЧП|МЧЖ|XK|OOO)\s*/i, "").replace(/[«"]/g, "").slice(0, 1)}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold group-hover:text-brand-700">{s.displayName}</div>
        {delivery && <div className="mt-0.5 text-sm font-medium text-gray-700">🚚 {delivery}</div>}
        {minOrder && <div className="mt-0.5 text-sm text-gray-600">{minOrder}</div>}
        {s.description && <div className="mt-0.5 line-clamp-2 text-sm text-gray-500">{s.description}</div>}
        <div className="mt-1.5 text-sm font-medium text-brand-700"><Tr>Открыть каталог</Tr></div>
      </div>
    </Link>
  );
}
