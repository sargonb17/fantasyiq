import { z } from "zod";
import { normalizeTeamAbbr } from "@/lib/domain/defaults";
import type { BdlPlayer } from "@/lib/integrations/stats/balldontlie";
import { bdlGet, StatsError, statsConfigured } from "@/lib/integrations/stats/server";

const Body = z.object({
  players: z.array(z.object({ id: z.string(), name: z.string().min(1).max(80), team: z.string().max(5).optional() })).max(25),
});

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, "").replace(/[^a-z]/g, "");

/** Match app players to balldontlie player ids by name (and team when ambiguous). */
export async function POST(req: Request) {
  if (!statsConfigured()) return Response.json({ error: "NBA stats provider is not configured." }, { status: 503 });
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }
  const matches: Record<string, number> = {};
  const unmatched: string[] = [];
  try {
    for (const p of body.players) {
      const parts = p.name.trim().split(/\s+/);
      const last = parts.slice(1).join(" ") || parts[0];
      const res = await bdlGet<{ data: BdlPlayer[] }>("players", [["search", last], ["per_page", 100]]);
      const target = norm(p.name);
      let cands = res.data.filter((c) => norm(`${c.first_name} ${c.last_name}`) === target);
      if (cands.length > 1 && p.team) {
        const byTeam = cands.filter((c) => c.team && normalizeTeamAbbr(c.team.abbreviation) === p.team);
        if (byTeam.length) cands = byTeam;
      }
      if (cands[0]) matches[p.id] = cands[0].id;
      else unmatched.push(p.name);
    }
    return Response.json({ matches, unmatched });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Request failed", matches, unmatched }, { status: e instanceof StatsError && e.status ? e.status : 502 });
  }
}
