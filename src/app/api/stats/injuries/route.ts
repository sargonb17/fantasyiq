import { z } from "zod";
import { mapInjury, type BdlInjury } from "@/lib/integrations/stats/balldontlie";
import { bdlAll, StatsError, statsConfigured } from "@/lib/integrations/stats/server";
import type { InjuryInfo } from "@/lib/domain/types";

const Body = z.object({ ids: z.array(z.number().int().positive()).min(1).max(100) });

/** Current injury report for the given players (balldontlie plan with injuries required). */
export async function POST(req: Request) {
  if (!statsConfigured()) return Response.json({ error: "NBA stats provider is not configured." }, { status: 503 });
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }
  try {
    const today = new Date().toISOString().slice(0, 10);
    const rows = await bdlAll<BdlInjury>("player_injuries", body.ids.map((id) => ["player_ids[]", id] as [string, number]), 5);
    const injuries: Record<number, InjuryInfo> = {};
    for (const r of rows) injuries[r.player.id] = mapInjury(r, today);
    return Response.json({ injuries });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Request failed" }, { status: e instanceof StatsError && e.status ? e.status : 502 });
  }
}
