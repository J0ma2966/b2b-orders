import { redirect } from "next/navigation";

// Остатки теперь в общем списке товаров («Товары»): там же «Заканчиваются» и «Закончились».
// Старые ссылки (уведомления, закладки) ведут туда же.
export default async function StockPage({ searchParams }: PageProps<"/supplier/stock">) {
  const sp = await searchParams;
  const stock = sp.status === "low" || sp.status === "empty" ? sp.status : "";
  const q = typeof sp.q === "string" ? sp.q : "";
  const params = new URLSearchParams({ ...(stock && { stock }), ...(q && { q }) }).toString();
  redirect(`/supplier/catalog${params ? `?${params}` : ""}`);
}
