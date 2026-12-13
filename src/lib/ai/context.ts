import { findTrades } from "@/lib/analytics/finder";
import type { LeagueModel } from "@/lib/analytics/model";
import { projectMatchup } from "@/lib/analytics/matchup";
import { analyzeRoster } from "@/lib/analytics/roster";
import { addDays, gamesForTeam, hasScheduleCoverage } from "@/lib/analytics/schedule";
import { formatCategory } from "@/lib/analytics/stats";
import { rankFreeAgents } from "@/lib/analytics/waivers";
import type { Player, StatLine, StatWindow } from "@/lib/domain/types";
import { SOURCE_LABEL } from "@/lib/domain/types";

function compactLine(line: StatLine | undefined) {
  if (!line) return null;
  const pct = (m: number, a: number) => (a > 0 ? +(m / a).toFixed(3) : null);
  return {
    gp: line.gp,
    min: line.min,
    pts: line.pts,
    reb: line.reb,
    ast: line.ast,
    stl: line.stl,
    blk: line.blk,
    tov: line.tov,
    tpm: line.tpm,
    fg_pct: pct(line.fgm, line.fga),
    fga: line.fga,
    ft_pct: pct(line.ftm, line.fta),
    fta: line.fta,
  };
}

function playerSummary(model: LeagueModel, p: Player, windows: StatWindow[] = ["season", "l14", "l7"]) {
  const v = model.value(p.id);
  return {
    name: p.name,
    nbaTeam: p.nbaTeam,
    positions: p.positions.join("/"),
    injury: p.injury && p.injury.status !== "healthy" ? { status: p.injury.status, note: p.injury.note ?? null } : p.injury ? "healthy" : "unknown",
    stats: Object.fromEntries(windows.map((w) => [w, compactLine(p.stats[w])])),
    statsSource: p.statsSource ? SOURCE_LABEL[p.statsSource] : "none",
    categoryZ: v.z,
    totalZ: v.total,
  };
}

/**
 * Build a compact, factual snapshot of everything the app knows, for the AI
 * advisor. The model is instructed to answer only from this snapshot.
 */
export function buildAdvisorContext(model: LeagueModel, today: string, untouchable: string[] = []) {
  const { data } = model;
  const s = data.settings;
  const my = model.myTeam;
  const analysis = analyzeRoster(model);
  const missing: string[] = [];

  const myPlayers = (my?.playerIds ?? []).map((id) => data.players[id]).filter(Boolean);
  if (myPlayers.length === 0) missing.push("No roster has been entered for the user's team.");
  if (model.otherTeams.length === 0) missing.push("Other teams' rosters are not loaded; league comparisons use a synthetic average team.");
  if (!data.matchup) missing.push("No weekly matchup data is loaded.");
  if (!hasScheduleCoverage(data.schedule, today, addDays(today, 6))) missing.push("No NBA schedule data for the next 7 days; games are estimated at league average (3.5/week).");
  if (data.standings.length === 0) missing.push("No league standings are loaded.");
  if (myPlayers.some((p) => !p.stats.season)) missing.push("Some rostered players have no season stats.");
  if (!myPlayers.some((p) => p.stats.l7 || p.stats.l14)) missing.push("No recent-window (L7/L14) stats are loaded.");
  if (!myPlayers.some((p) => p.injury)) missing.push("No injury information is loaded.");
  missing.push("No projections from an external projection provider exist; any 'projection' is FantasyIQ's own estimate from historical averages.");

  const sampleMode = s.settingsSource === "sample";

  const matchup = data.matchup ? projectMatchup(model, data.matchup, data.schedule, { from: today }) : undefined;
  const opp = data.matchup ? data.teams.find((t) => t.id === data.matchup!.opponent.teamId) : undefined;
  const waivers = rankFreeAgents(model, data.schedule, { today, impactTopN: 10 }).slice(0, 15);
  const trades = findTrades(model, { maxPerSide: 2, limit: 6, untouchable });
  const ranks = model.categoryRanks();

  const name = (id: string) => data.players[id]?.name ?? id;

  return {
    generatedFor: today,
    dataMode: sampleMode
      ? "SAMPLE DATA — all players, stats and schedule are fictional, generated for demonstration. Say so if the user asks about real NBA players."
      : "User-provided data (manual entry, CSV, Yahoo and/or stats provider).",
    statWindowInUse: model.window,
    league: {
      name: s.name,
      teams: s.teamCount,
      format: s.format,
      categories: s.categories.map((c) => c.label),
      primaryPriorities: s.primaryPriorities.map((id) => s.categories.find((c) => c.id === id)?.label ?? id),
      secondaryPriorities: s.secondaryPriorities.map((id) => s.categories.find((c) => c.id === id)?.label ?? id),
      tradePhilosophy: s.tradePhilosophy,
      rosterSlots: s.rosterSlots.map((r) => `${r.slot}x${r.count}`).join(", "),
      settingsSource: SOURCE_LABEL[s.settingsSource],
    },
    myTeam: my
      ? {
          name: my.name,
          players: myPlayers.map((p) => ({ ...playerSummary(model, p), untouchable: untouchable.includes(p.id) })),
        }
      : null,
    rosterAnalysis: analysis
      ? {
          expectedCategoryWinsPerWeek: +analysis.h2hAvgWins.toFixed(2),
          comparedAgainst: analysis.synthetic ? "synthetic average team" : "every other league team",
          categories: analysis.categories.map((c) => ({
            cat: c.cat.label,
            weeklyValue: formatCategory(c.cat, c.value),
            leagueRank: c.rank ?? null,
            winProbVsAvgOpponent: +c.winProb.toFixed(2),
            label: c.label,
            surplus: c.surplus,
          })),
          players: analysis.players.map((p) => ({
            name: name(p.playerId),
            expectedCatWinsAddedOverReplacement: p.marginalWins,
            tag: p.tag,
            reasons: p.reasons,
          })),
          redundancy: analysis.redundancy.map((r) => r.note),
        }
      : null,
    otherTeams: model.otherTeams.map((t) => ({
      name: t.name,
      manager: t.manager ?? null,
      categoryRanks: Object.fromEntries(model.cats.map((c) => [c.label, ranks[t.id]?.[c.id] ?? null])),
      players: t.playerIds.map((id) => {
        const p = data.players[id];
        const l = p ? model.line(id) : undefined;
        return p
          ? {
              name: p.name,
              pos: p.positions.join("/"),
              injury: p.injury?.status ?? "unknown",
              totalZ: model.value(id).total,
              perGame: compactLine(l),
            }
          : null;
      }),
    })),
    standings: data.standings.map((r) => ({
      team: data.teams.find((t) => t.id === r.teamId)?.name ?? r.teamId,
      w: r.wins,
      l: r.losses,
      t: r.ties,
      rank: r.rank ?? null,
    })),
    matchup:
      matchup && data.matchup
        ? {
            week: data.matchup.week,
            dates: `${data.matchup.weekStart} to ${data.matchup.weekEnd}`,
            opponent: opp?.name ?? null,
            currentTotalsSource: SOURCE_LABEL[data.matchup.source],
            gamesPlayed: { me: data.matchup.me.gamesPlayed, opponent: data.matchup.opponent.gamesPlayed },
            projectedRemainingGames: { me: +matchup.me.gamesRemaining.toFixed(1), opponent: +matchup.opp.gamesRemaining.toFixed(1) },
            gamesBasis: matchup.scheduleBasis === "schedule" ? "real schedule" : "league-average estimate",
            categories: matchup.categories.map((c) => ({
              cat: c.cat.label,
              meNow: formatCategory(c.cat, c.mineCurrent),
              oppNow: formatCategory(c.cat, c.oppCurrent),
              meProjected: formatCategory(c.cat, c.mineProjected),
              oppProjected: formatCategory(c.cat, c.oppProjected),
              winProb: +c.winProb.toFixed(2),
              stance: c.stance,
            })),
            expectedCategoryWins: +matchup.expectedWins.toFixed(2),
          }
        : null,
    freeAgents: waivers.map((c) => ({
      ...playerSummary(model, c.player, ["season", "l14"]),
      fitScore: c.fitScore,
      minutesTrend: c.minutesTrend ?? null,
      gamesNext7Days: c.upcomingGames ?? null,
      expectedCatWinsGainIfAdded: c.h2hGain ?? null,
      flags: c.flags,
    })),
    modelTradeIdeas: trades.map((t) => ({
      partner: t.partner.name,
      give: t.give.map(name),
      get: t.get.map(name),
      myExpectedCatWinsChange: +t.evaluation.me.delta.toFixed(2),
      partnerExpectedCatWinsChange: +t.evaluation.partner.delta.toFixed(2),
      summary: t.evaluation.summary,
      rationale: t.rationale,
    })),
    upcomingGamesNext7Days: myPlayers.map((p) => ({
      player: p.name,
      games: hasScheduleCoverage(data.schedule, today, addDays(today, 6))
        ? gamesForTeam(data.schedule, p.nbaTeam, today, addDays(today, 6)).map((g) => `${g.date} ${g.home === p.nbaTeam ? "vs" : "@"} ${g.home === p.nbaTeam ? g.away : g.home}`)
        : "unknown",
    })),
    missingData: missing,
    methodology:
      "Values are z-scores vs the player pool per category (percentages volume-weighted). Team strength = per-game lines × expected games. Win probabilities use a normal approximation of weekly category totals. Trade and waiver impacts are changes in expected categories won per week against every other team.",
  };
}

export type AdvisorContext = ReturnType<typeof buildAdvisorContext>;
