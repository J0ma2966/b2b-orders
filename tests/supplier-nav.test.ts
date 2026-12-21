import { describe, expect, it } from "vitest";
import { SUPPLIER_GROUPS, supplierGroups, supplierWhere } from "@/app/supplier/nav";

describe("меню поставщика: 5 групп и «Где я»", () => {
  it("5 групп, каждый раздел ровно в одной группе", () => {
    expect(SUPPLIER_GROUPS.map((g) => g.key)).toEqual(["today", "orders", "stock", "money", "settings"]);
    const hrefs = SUPPLIER_GROUPS.flatMap((g) => g.items.map((i) => i.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("на главной нет «Назад»", () => {
    expect(supplierWhere("/supplier")?.back).toBeNull();
  });

  it("раздел → назад на главную, страница внутри → назад в раздел", () => {
    expect(supplierWhere("/supplier/catalog")).toMatchObject({ back: "/supplier", group: { key: "stock" } });
    // Остатки внутри «Товаров»: страница единицы склада → назад к товарам
    expect(supplierWhere("/supplier/stock/u1")).toMatchObject({ back: "/supplier/catalog", section: { href: "/supplier/catalog" } });
    expect(supplierWhere("/supplier/income")).toMatchObject({ back: "/supplier", group: { key: "stock" } });
    const order = supplierWhere("/supplier/orders/abc")!;
    expect(order.group.key).toBe("orders");
    expect(order.back).toBe("/supplier/orders");
    expect(order.crumbs.at(-1)?.label).toBe("Заказ");
    expect(supplierWhere("/supplier/territory/days")).toMatchObject({ back: "/supplier/territory" });
    expect(supplierWhere("/supplier/catalog/new")?.crumbs.at(-1)?.label).toBe("Новый товар");
  });

  it("страница «Настройки» и личные страницы — в группе «Настройки»", () => {
    expect(supplierWhere("/supplier/more")).toMatchObject({ back: "/supplier", group: { key: "settings" } });
    expect(supplierWhere("/account")?.group.key).toBe("settings");
  });

  it("«Как вы продаёте?» прячет ненужные разделы", () => {
    const has = (mode: Parameters<typeof supplierGroups>[0], href: string) => supplierGroups(mode).some((g) => g.items.some((i) => i.href === href));
    expect(has("SELF", "/supplier/cash")).toBe(false);
    expect(has("SELF", "/supplier/delivery")).toBe(true);
    expect(has("COURIERS", "/supplier/delivery")).toBe(false);
    expect(has("COURIERS", "/supplier/cash")).toBe(true);
    expect(has(null, "/supplier/cash") && has(null, "/supplier/delivery")).toBe(true);
    // Дилеры — только у завода, который продаёт через дилеров
    expect(has("DEALERS", "/supplier/dealers")).toBe(true);
    expect(has(null, "/supplier/dealers") || has("COURIERS", "/supplier/dealers") || has("SELF", "/supplier/dealers")).toBe(false);
    expect(supplierWhere("/supplier/dealers/d1")).toMatchObject({ back: "/supplier/dealers", crumbs: expect.arrayContaining([{ label: "Дилер", href: "/supplier/dealers/d1" }]) });
  });
});
