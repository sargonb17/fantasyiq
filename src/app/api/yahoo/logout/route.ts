import { clearTokens } from "@/lib/integrations/yahoo/client";

export async function POST() {
  await clearTokens();
  return Response.json({ ok: true });
}
