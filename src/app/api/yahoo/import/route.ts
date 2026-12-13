import { connection } from "next/server";
import { YahooError, yahooConfigured, yahooGet } from "@/lib/integrations/yahoo/client";
import {
  parseFreeAgents,
  parseLeagueSettings,
  parseMyMatchup,
  parsePlayersWithStats,
  parseStandings,
  parseTeamsWithRosters,
  totalsToLine,
} from "@/lib/integrations/yahoo/parse";
import type { Player, StatWindow } from "@/lib/domain/types";

/**
 * Import a Yahoo league: settings, teams + rosters, standings, current
 * matchup, top free agents, and (best-effort) player stats for season,
 * last week and last month. Returns normalized data; the client merges it
 * into local storage.
 */
export async function GET(req: Request) {
  await connection();
  if (!yahooConfigured()) return Response.json({ error: "Yahoo integration is not configured." }, { status: 503 });
  const key = new URL(req.url).searchParams.get("league");
  if (!key || !/^[\w.]+$/.test(key)) return Response.json({ error: "Missing or invalid league key." }, { status: 400 });
  const today = new Date().toISOString().slice(0, 10);
  const warnings: string[] = [];
  try {
    const settings = parseLeagueSettings(await yahooGet(`league/${key}/settings`));
    if (settings.unsupportedCategories.length)
      warnings.push(`Categories not yet supported by FantasyIQ analysis: ${settings.unsupportedCategories.join(", ")}.`);
    const teams = parseTeamsWithRosters(await yahooGet(`league/${key}/teams/roster`), today);
    const standings = parseStandings(await yahooGet(`league/${key}/standings`));

    const mine = teams.find((t) => t.isOwnedByCurrentLogin);
    let matchup;
    if (mine && settings.format !== "roto") {
      try {
        matchup = parseMyMatchup(await yahooGet(`league/${key}/scoreboard`), mine.team.externalIds!.yahoo!);
      } catch {
        warnings.push("Could not load the current matchup scoreboard.");
      }
    }

    let freeAgents: Player[] = [];
    try {
      const pages = await Promise.all(
        [0, 25, 50, 75].map((start) => yahooGet(`league/${key}/players;status=A;sort=AR;count=25;start=${start}`)),
      );
      freeAgents = pages.flatMap((p) => parseFreeAgents(p, today));
    } catch {
      warnings.push("Could not load free agents.");
    }

    // Player stats (best-effort). Yahoo reports totals per coverage period; we convert with games played.
    const all = new Map<string, Player>();
    for (const t of teams) for (const p of t.players) all.set(p.externalIds!.yahoo!, p);
    for (const p of freeAgents) if (!all.has(p.externalIds!.yahoo!)) all.set(p.externalIds!.yahoo!, p);
    const keys = [...all.keys()];
    const coverage: [StatWindow, string][] = [
      ["season", "type=season"],
      ["l7", "type=lastweek"],
      ["l30", "type=lastmonth"],
    ];
    let statsWithoutGp = 0;
    for (const [window, q] of coverage) {
      for (let i = 0; i < keys.length; i += 25) {
        const batch = keys.slice(i, i + 25);
        try {
          const json = await yahooGet(`league/${key}/players;player_keys=${batch.join(",")}/stats;${q}`);
          for (const { key: pk, totals } of parsePlayersWithStats(json)) {
            const line = totalsToLine(totals);
            const p = all.get(pk);
            if (!p) continue;
            if (line) {
              p.stats[window] = line;
              p.statsSource = "yahoo";
              p.statsUpdatedAt = today;
            } else if (Object.keys(totals).length) statsWithoutGp++;
          }
        } catch {
          warnings.push(`Could not load ${window} stats for some players.`);
          break;
        }
      }
    }
    if (statsWithoutGp > 0)
      warnings.push("Yahoo did not report games played for some players, so their per-game averages could not be computed. Connect the NBA stats provider to fill them.");
    warnings.push('Yahoo "last week" / "last month" windows are mapped to L7 / L30.');

    return Response.json({
      settings,
      teams: teams.map((t) => t.team),
      players: [...all.values()],
      standings,
      matchup: matchup ?? null,
      myTeamFound: Boolean(mine),
      warnings,
    });
  } catch (e) {
    const status = e instanceof YahooError && e.status ? e.status : 502;
    return Response.json({ error: e instanceof Error ? e.message : "Yahoo request failed" }, { status });
  }
}
