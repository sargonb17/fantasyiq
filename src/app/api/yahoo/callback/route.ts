import { cookies } from "next/headers";
import { exchangeCode, saveTokens, STATE_COOKIE, yahooConfigured } from "@/lib/integrations/yahoo/client";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (status: string) => Response.redirect(`${url.origin}/data?yahoo=${status}#yahoo`, 302);
  if (!yahooConfigured()) return back("not-configured");
  const jar = await cookies();
  const expected = jar.get(STATE_COOKIE)?.value;
  jar.delete(STATE_COOKIE);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (url.searchParams.get("error")) return back("denied");
  if (!code || !state || !expected || state !== expected) return back("state-mismatch");
  try {
    await saveTokens(await exchangeCode(code, url.origin));
    return back("connected");
  } catch {
    return back("token-error");
  }
}
