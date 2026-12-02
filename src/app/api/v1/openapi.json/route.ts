import { json } from "@/lib/api/http";
import { openapi } from "@/lib/api/openapi";

export async function GET() {
  return json(openapi, 200, { "Cache-Control": "public, max-age=300" });
}
