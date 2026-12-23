import Link from "next/link";
import { Tr } from "@/components/ui/tr";

// «Не найдено» внутри приложения магазина: с нижним меню и в его салатово-чёрной гамме
export default function ShopNotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center justify-center px-4 py-16 text-center">
      <div className="font-display text-5xl font-bold text-gray-300">404</div>
      <h1 className="mt-2 font-display text-xl font-bold"><Tr>Страница не найдена</Tr></h1>
      <p className="mt-1 text-[15px] text-gray-600"><Tr>Возможно, ссылка устарела или у вас нет доступа к этому разделу.</Tr></p>
      <Link href="/shop" className="mt-6 flex min-h-12 w-full items-center justify-center rounded-[1.25rem] border border-black/10 bg-night text-[15px] font-bold text-lime">
        <Tr>На главную</Tr>
      </Link>
    </div>
  );
}
