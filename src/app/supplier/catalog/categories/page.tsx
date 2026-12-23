import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { Card, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { db } from "@/lib/db";
import { requireActiveSupplier } from "@/lib/auth/current";
import { toggleCategoryAction } from "../actions";
import { CategoryForm } from "./form";
import { getT } from "@/lib/i18n/server";

// Категории: сверху «Новая категория», ниже короткие строки «название · N товаров».
// Переименовать и скрыть — по кнопке «Изменить» в строке, чтобы список не растягивался.
export default async function CategoriesPage() {
  const t = await getT();
  const ctx = await requireActiveSupplier();
  const categories = await db.category.findMany({
    where: { supplierId: ctx.supplier.id },
    include: { _count: { select: { products: { where: { archivedAt: null } } } } },
    orderBy: [{ isArchived: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
  });
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title="Категории" subtitle={t("Всего: {n}", { n: categories.length })} />
      <Card data-testid="category-new">
        <h2 className="mb-3 text-base font-semibold">{t("Новая категория")}</h2>
        <CategoryForm />
      </Card>
      <Card className="p-0 sm:p-0">
        {categories.length === 0 ? (
          <p className="p-4 text-sm text-gray-500">{t("Категорий пока нет")}</p>
        ) : (
          <ul className="divide-y divide-gray-100" data-testid="category-list">
            {categories.map((c) => (
              <li key={c.id}>
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1">
                      <span className={c.isArchived ? "block text-[15px] font-semibold text-gray-400" : "block text-[15px] font-semibold"}>{c.name}</span>
                      <span className="block text-sm text-gray-500">
                        {c.isArchived ? t("Скрыта от магазинов") : `${c._count.products} ${t.plural(c._count.products, "товар", "товара", "товаров")}`}
                      </span>
                    </span>
                    <span className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl bg-surface px-3 text-sm font-semibold text-gray-700 ring-1 ring-gray-300">
                      {t("Изменить")}
                      <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
                    </span>
                  </summary>
                  <div className="space-y-3 bg-gray-50 px-4 pt-1 pb-4">
                    <CategoryForm id={c.id} name={c.name} />
                    <div className="grid grid-cols-2 gap-2">
                      <Link href={`/supplier/catalog?status=${c.id}`} className="flex min-h-11 items-center justify-center rounded-xl bg-surface px-3 text-sm font-semibold text-brand-700 ring-1 ring-brand-200">
                        {t("Товары")}
                      </Link>
                      <form action={toggleCategoryAction} className="contents">
                        <input type="hidden" name="id" value={c.id} />
                        <SubmitButton variant="secondary" className="min-h-11 w-full" pendingText="…">
                          {c.isArchived ? t("Вернуть") : t("Скрыть")}
                        </SubmitButton>
                      </form>
                    </div>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
