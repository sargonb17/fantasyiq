import { connection } from "next/server";
import { YahooError, yahooConfigured, yahooGet } from "@/lib/integrations/yahoo/client";
import { parseUserLeagues } from "@/lib/integrations/yahoo/parse";

export async function GET() {
  await connection();
  if (!yahooConfigured()) return Response.json({ error: "Yahoo integration is not configured." }, { status: 503 });
  try {
    const json = await yahooGet("users;use_login=1/games;game_codes=nba/leagues");
    return Response.json({ leagues: parseUserLeagues(json) });
  } catch (e) {
    const status = e instanceof YahooError && e.status ? e.status : 502;
    return Response.json({ error: e instanceof Error ? e.message : "Yahoo request failed" }, { status });
  }
}
