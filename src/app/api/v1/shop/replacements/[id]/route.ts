import { shopAuth } from "@/lib/api/auth";
import { api, json, tOf } from "@/lib/api/http";
import { replacementView } from "@/lib/api/replacements";

export const GET = api<RouteContext<"/api/v1/shop/replacements/[id]">>(async (req, { params }) => {
  const ctx = await shopAuth(req);
  const { id } = await params;
  return json({ replacement: await replacementView(ctx, id, tOf(req)) });
});
