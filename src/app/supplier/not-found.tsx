import { ButtonLink } from "@/components/ui";
import { Tr } from "@/components/ui/tr";

// «Не найдено» внутри кабинета поставщика: с меню и в фиолетовой гамме кабинета
export default function SupplierNotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center justify-center px-4 py-16 text-center">
      <div className="text-5xl font-semibold text-gray-300">404</div>
      <h1 className="mt-2 text-xl font-semibold"><Tr>Страница не найдена</Tr></h1>
      <p className="mt-1 text-[15px] text-gray-600"><Tr>Возможно, ссылка устарела или у вас нет доступа к этому разделу.</Tr></p>
      <ButtonLink href="/supplier" className="mt-6 min-h-12 w-full text-[15px]">На главную</ButtonLink>
    </div>
  );
}
