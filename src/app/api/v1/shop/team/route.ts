import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { normalizePhone } from "@/lib/phone";
import { OrderError } from "@/lib/orders";
import { addShopStaff } from "@/lib/shop-team";
import { shopAuth } from "@/lib/api/auth";
import { ApiError, api, json, readBody } from "@/lib/api/http";
import { teamView } from "@/lib/api/shop-profile";

// Сотрудники магазина (М6): продавцы собирают корзину и принимают товар; оформление,
// отмена, долги и профиль — у владельца. Раздел только для владельца.
export const GET = api(async (req) => {
  const ctx = await shopAuth(req, { owner: true });
  return json(await teamView(ctx.shop.id));
});

const PHONE = "Телефон в формате +998 90 123-45-67";
const schema = z.object({
  fullName: z.string({ error: "Обязательное поле" }).trim().min(1, "Обязательное поле").max(200),
  phone: z.string({ error: PHONE }).transform((v, c) => normalizePhone(v) ?? (c.addIssue({ code: "custom", message: PHONE }), z.NEVER)),
});

// Добавить сотрудника. Новому человеку создаётся учётная запись с временным паролем
// (tempPassword — показать владельцу один раз, при первом входе сотрудник задаст свой);
// если телефон уже зарегистрирован, tempPassword = null — входит со своим паролем.
// Временный пароль нигде не сохраняется открытым текстом, поэтому повтор запроса после обрыва связи
// получит «Этот пользователь уже в команде» — тогда выдайте пароль заново через reset-password.
export const POST = api(async (req) => {
  const ctx = await shopAuth(req, { owner: true });
  const d = await readBody(req, schema);
  let r;
  try {
    r = await addShopStaff(ctx.shop, d.fullName, d.phone);
  } catch (e) {
    if (e instanceof OrderError) throw new ApiError(400, "validation_error", "Проверьте данные", undefined, { phone: [e.message] });
    throw e;
  }
  await writeAudit({ entity: "ShopMember", entityId: r.member.id, action: "create", actorRole: "SHOP", shopId: ctx.shop.id, changes: [{ field: "role", old: null, new: "STAFF" }, { field: "user", old: null, new: d.phone }] });
  return json({ memberId: r.member.id, tempPassword: r.tempPassword, ...(await teamView(ctx.shop.id)) }, 201);
});
