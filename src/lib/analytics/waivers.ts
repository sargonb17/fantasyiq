import type { NbaGame, Player } from "@/lib/domain/types";
import type { LeagueModel } from "./model";
import { analyzeRoster } from "./roster";
import { addDays, gamesForTeam, hasScheduleCoverage } from "./schedule";
import { isUnavailable, minutesTrend } from "./stats";
import { blendedLine, buildBaseline, playerZ } from "./valuation";

export interface WaiverCandidate {
  player: Player;
  /** Z-scores of a recency-weighted blend of windows. */
  z: Record<string, number>;
  seasonZ: number;
  recentZ: number | undefined;
  /** Weighted by my team's category needs and priorities. */
  fitScore: number;
  overall: number;
  minutesTrend?: number;
  upcomingGames?: number;
  /** Expected category wins gained if added in place of my lowest-impact player. */
  h2hGain?: number;
  flags: string[];
}

export interface WaiverOptions {
  today: string;
  /** Days ahead used for "upcoming games". */
  horizonDays?: number;
  /** Compute the (slower) roster-swap impact for the top N. */
  impactTopN?: number;
}

/**
 * Rank free agents by a blend of season value, recent form, minutes trend,
 * upcoming games and fit with my team's category needs.
 */
export function rankFreeAgents(model: LeagueModel, schedule: NbaGame[], opts: WaiverOptions): WaiverCandidate[] {
  const horizon = opts.horizonDays ?? 7;
  const end = addDays(opts.today, horizon - 1);
  const scheduleKnown = hasScheduleCoverage(schedule, opts.today, end);
  const recentBase = buildBaseline(model.allPlayers, model.cats, "l14");

  const analysis = analyzeRoster(model);
  const needs: Record<string, number> = {};
  for (const c of analysis?.categories ?? []) {
    // Categories I'm losing get more weight; ones I'm dominating get less.
    needs[c.cat.id] = c.surplus ? 0.5 : c.label === "weakness" ? 1.5 : c.label === "strength" ? 0.85 : 1.1;
  }

  const out: WaiverCandidate[] = [];
  for (const p of model.freeAgents) {
    if (!p.stats.season && !p.stats.l14 && !p.stats.l7) continue;
    const blend = blendedLine(p);
    const z = playerZ(blend, model.cats, model.base);
    const seasonZ = sum(Object.values(playerZ(p.stats.season, model.cats, model.base)));
    const recent = p.stats.l14 ?? p.stats.l7;
    const recentZ = recent ? sum(Object.values(playerZ(recent, model.cats, recentBase))) : undefined;
    let fitScore = 0;
    for (const c of model.cats) fitScore += z[c.id] * (model.weights[c.id] ?? 1) * (needs[c.id] ?? 1);
    const mt = minutesTrend(p);
    const games = scheduleKnown ? gamesForTeam(schedule, p.nbaTeam, opts.today, end).length : undefined;

    const flags: string[] = [];
    if (mt !== undefined && mt >= 4) flags.push(`Minutes up ${mt.toFixed(1)}/g over the last 2 weeks`);
    if (mt !== undefined && mt <= -4) flags.push(`Minutes down ${Math.abs(mt).toFixed(1)}/g recently`);
    if (recentZ !== undefined && recentZ - seasonZ >= 2.5) flags.push("Recent production well above season average");
    if (games !== undefined && games >= 4) flags.push(`${games} games in the next ${horizon} days`);
    if (isUnavailable(p)) flags.push(`Currently ${p.injury?.status?.replace(/-/g, " ")}`);
    if (p.usage !== undefined) flags.push(`Usage ${p.usage.toFixed(1)}%`);

    let overall = fitScore;
    if (mt !== undefined) overall += Math.max(-1.5, Math.min(1.5, mt / 4));
    if (games !== undefined) overall += (games - 3.5) * 0.6;
    if (isUnavailable(p)) overall -= 6;

    out.push({
      player: p,
      z,
      seasonZ: round(seasonZ),
      recentZ: recentZ !== undefined ? round(recentZ) : undefined,
      fitScore: round(fitScore),
      overall: round(overall),
      minutesTrend: mt,
      upcomingGames: games,
      flags,
    });
  }
  out.sort((a, b) => b.overall - a.overall);

  // Roster-swap impact for the top candidates.
  const my = model.myTeam;
  const topN = opts.impactTopN ?? 15;
  if (my && my.playerIds.length > 0 && analysis) {
    const dropId = [...analysis.players].sort((a, b) => a.marginalWins - b.marginalWins)[0]?.playerId;
    const base = model.h2h(model.teamTotals(my), my.id).avgWins;
    for (const c of out.slice(0, topN)) {
      const ids = [...my.playerIds.filter((id) => id !== dropId), c.player.id];
      const after = model.h2h(model.totals(model.entries(ids)), my.id).avgWins;
      c.h2hGain = round(after - base, 3);
    }
  }
  return out;
}

/** Streaming: best short-term adds given games in the window. */
export function streamingTargets(candidates: WaiverCandidate[], minGames = 3): WaiverCandidate[] {
  return candidates
    .filter((c) => (c.upcomingGames ?? 0) >= minGames && !c.flags.some((f) => f.startsWith("Currently")))
    .sort((a, b) => (b.upcomingGames ?? 0) * Math.max(0.1, b.fitScore + 3) - (a.upcomingGames ?? 0) * Math.max(0.1, a.fitScore + 3));
}

function sum(xs: number[]) {
  return xs.reduce((a, b) => a + b, 0);
}
function round(n: number, d = 2) {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}
