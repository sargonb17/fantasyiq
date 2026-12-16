import { cookies } from "next/headers";
import { exchangeCode, publicOrigin, redirectBack, saveTokens, STATE_COOKIE, yahooConfigured } from "@/lib/integrations/yahoo/client";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (status: string) => redirectBack(`/data?yahoo=${status}#yahoo`);
  if (!yahooConfigured()) return back("not-configured");
  const jar = await cookies();
  const expected = jar.get(STATE_COOKIE)?.value;
  jar.delete(STATE_COOKIE);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (url.searchParams.get("error")) return back("denied");
  if (!code || !state || !expected || state !== expected) return back("state-mismatch");
  try {
    await saveTokens(await exchangeCode(code, publicOrigin(req)));
    return back("connected");
  } catch {
    return back("token-error");
  }
}
