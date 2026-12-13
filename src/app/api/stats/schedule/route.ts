import { connection } from "next/server";
import { gameToNbaGame, type BdlGame } from "@/lib/integrations/stats/balldontlie";
import { bdlAll, StatsError, statsConfigured } from "@/lib/integrations/stats/server";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: Request) {
  await connection();
  if (!statsConfigured()) return Response.json({ error: "NBA stats provider is not configured." }, { status: 503 });
  const u = new URL(req.url);
  const start = u.searchParams.get("start") ?? "";
  const end = u.searchParams.get("end") ?? "";
  if (!ISO.test(start) || !ISO.test(end) || end < start) return Response.json({ error: "Invalid date range." }, { status: 400 });
  try {
    const games = await bdlAll<BdlGame>("games", [["start_date", start], ["end_date", end]], 20);
    return Response.json({ games: games.map(gameToNbaGame) });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Request failed" }, { status: e instanceof StatsError && e.status ? e.status : 502 });
  }
}
