import type { CategoryDef, Matchup, NbaGame, StatKey } from "@/lib/domain/types";
import { categoryWinProb, type Totals } from "./h2h";
import type { LeagueModel } from "./model";
import { availabilityRate, gamesForTeam, hasScheduleCoverage } from "./schedule";
import { categoryValue, statOf } from "./stats";

export interface SideProjection {
  current: Totals;
  remaining: Totals;
  projected: Totals;
  gamesPlayed: number;
  gamesRemaining: number;
  perPlayer: { playerId: string; games: number }[];
}

export interface CategoryOutlook {
  cat: CategoryDef;
  mineCurrent: number;
  oppCurrent: number;
  mineProjected: number;
  oppProjected: number;
  winProb: number;
  stance: "locked" | "lean-win" | "swing" | "lean-loss" | "concede";
}

export interface MatchupProjection {
  me: SideProjection;
  opp: SideProjection;
  categories: CategoryOutlook[];
  expectedWins: number;
  scheduleBasis: "schedule" | "estimate";
  target: CategoryDef[];
  concede: CategoryDef[];
}

export interface SimulationOptions {
  /** Projection start (usually today). Games before this are assumed already in `current`. */
  from: string;
  /** Players toggled off (benched / dropped) on my side. */
  benched?: string[];
  /** Free agents added on my side for the rest of the week. */
  added?: string[];
  /** Opponent players toggled off. */
  oppBenched?: string[];
  /** Manual games-remaining overrides by player id. */
  gamesOverride?: Record<string, number>;
}

function sideProjection(
  model: LeagueModel,
  playerIds: string[],
  current: Totals,
  gamesPlayed: number,
  schedule: NbaGame[],
  from: string,
  to: string,
  overrides: Record<string, number>,
): SideProjection & { basis: "schedule" | "estimate" } {
  const known = hasScheduleCoverage(schedule, from, to);
  const keys = model.keys as StatKey[];
  const remaining: Totals = Object.fromEntries(keys.map((k) => [k, 0]));
  const perPlayer: { playerId: string; games: number }[] = [];
  const days = Math.max(0, (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1);
  for (const id of playerIds) {
    const p = model.player(id);
    const line = model.line(id);
    if (!p || !line) continue;
    let games: number;
    if (overrides[id] !== undefined) games = overrides[id];
    else if (known) games = gamesForTeam(schedule, p.nbaTeam, from, to).length * availabilityRate(p, model.teamGames);
    else games = (days / 7) * 3.5 * availabilityRate(p, model.teamGames);
    perPlayer.push({ playerId: id, games });
    for (const k of keys) remaining[k] = (remaining[k] ?? 0) + statOf(line, k) * games;
  }
  const projected: Totals = {};
  for (const k of keys) projected[k] = (current[k] ?? 0) + (remaining[k] ?? 0);
  return {
    current,
    remaining,
    projected,
    gamesPlayed,
    gamesRemaining: perPlayer.reduce((s, p) => s + p.games, 0),
    perPlayer,
    basis: known ? "schedule" : "estimate",
  };
}

export function projectMatchup(
  model: LeagueModel,
  matchup: Matchup,
  schedule: NbaGame[],
  opts: SimulationOptions,
): MatchupProjection | undefined {
  const me = model.data.teams.find((t) => t.id === matchup.me.teamId);
  const opp = model.data.teams.find((t) => t.id === matchup.opponent.teamId);
  if (!me || !opp) return undefined;
  const from = opts.from < matchup.weekStart ? matchup.weekStart : opts.from;
  const to = matchup.weekEnd;
  const overrides = opts.gamesOverride ?? {};
  const myIds = [...me.playerIds.filter((id) => !opts.benched?.includes(id)), ...(opts.added ?? [])];
  const oppIds = opp.playerIds.filter((id) => !opts.oppBenched?.includes(id));

  const mine = sideProjection(model, myIds, matchup.me.totals, matchup.me.gamesPlayed, schedule, from, to, overrides);
  const theirs = sideProjection(model, oppIds, matchup.opponent.totals, matchup.opponent.gamesPlayed, schedule, from, to, overrides);

  // Less of the week left = less uncertainty.
  const weekDays = (Date.parse(to) - Date.parse(matchup.weekStart)) / 86_400_000 + 1;
  const left = Math.max(0, (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1);
  const scale = Math.max(0.15, Math.sqrt(left / weekDays));

  const categories: CategoryOutlook[] = model.cats.map((cat) => {
    const p = categoryWinProb(cat, mine.projected, theirs.projected, scale);
    const stance: CategoryOutlook["stance"] =
      p >= 0.9 ? "locked" : p >= 0.65 ? "lean-win" : p > 0.35 ? "swing" : p > 0.12 ? "lean-loss" : "concede";
    return {
      cat,
      mineCurrent: categoryValue(cat, mine.current),
      oppCurrent: categoryValue(cat, theirs.current),
      mineProjected: categoryValue(cat, mine.projected),
      oppProjected: categoryValue(cat, theirs.projected),
      winProb: p,
      stance,
    };
  });
  return {
    me: mine,
    opp: theirs,
    categories,
    expectedWins: categories.reduce((s, c) => s + c.winProb, 0),
    scheduleBasis: mine.basis,
    target: categories.filter((c) => c.stance === "swing" || c.stance === "lean-loss").map((c) => c.cat),
    concede: categories.filter((c) => c.stance === "concede").map((c) => c.cat),
  };
}
