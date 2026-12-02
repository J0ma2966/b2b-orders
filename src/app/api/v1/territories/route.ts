import { createHash } from "node:crypto";
import { api, json, tOf } from "@/lib/api/http";
import { territoriesView } from "@/lib/api/shop-profile";

// Справочник территорий (регионы, города, районы) для регистрации и профиля магазина.
// Без входа. Меняется редко: приложение хранит его у себя и присылает If-None-Match
// с прошлым ETag — если ничего не изменилось, ответ 304 без тела.
export const GET = api(async (req) => {
  const territories = await territoriesView(tOf(req));
  const etag = `"${createHash("sha256").update(JSON.stringify(territories)).digest("base64url").slice(0, 27)}"`;
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": "no-cache" } });
  return json({ territories }, 200, { ETag: etag, "Cache-Control": "no-cache" });
});
