import { z } from "zod";
import { statToGameLog, type BdlStat, type BdlTeam } from "@/lib/integrations/stats/balldontlie";
import { bdlAll, bdlGet, StatsError, statsConfigured } from "@/lib/integrations/stats/server";
import type { GameLogEntry } from "@/lib/domain/types";

const Body = z.object({ ids: z.array(z.number().int().positive()).min(1).max(50), season: z.number().int().min(1990).max(2100) });

let teamCache: Map<number, string> | undefined;
async function teamMap() {
  if (!teamCache) {
    const res = await bdlGet<{ data: BdlTeam[] }>("teams");
    teamCache = new Map(res.data.map((t) => [t.id, t.abbreviation]));
  }
  return teamCache;
}

/** Regular-season game logs for up to 50 players (requires a balldontlie plan with game stats). */
export async function POST(req: Request) {
  if (!statsConfigured()) return Response.json({ error: "NBA stats provider is not configured." }, { status: 503 });
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }
  try {
    const teams = await teamMap();
    const rows = await bdlAll<BdlStat>(
      "stats",
      [["seasons[]", body.season], ["postseason", "false"], ...body.ids.map((id) => ["player_ids[]", id] as [string, number])],
      60,
    );
    const logs: Record<number, GameLogEntry[]> = {};
    for (const r of rows) {
      if (!r.game) continue;
      (logs[r.player.id] ??= []).push(statToGameLog(r, teams));
    }
    for (const k of Object.keys(logs)) logs[Number(k)].sort((a, b) => b.date.localeCompare(a.date));
    return Response.json({ logs });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Request failed" }, { status: e instanceof StatsError && e.status ? e.status : 502 });
  }
}
