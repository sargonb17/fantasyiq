import type { NbaGame, Player } from "@/lib/domain/types";

export const AVG_TEAM_GAMES_PER_WEEK = 3.5;
export const SEASON_GAMES = 82;

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return isoDate(d);
}

/** Monday-start fantasy week containing `iso`. */
export function weekBounds(iso: string): { start: string; end: string } {
  const d = new Date(iso + "T12:00:00Z");
  const dow = (d.getUTCDay() + 6) % 7; // 0 = Monday
  const start = addDays(iso, -dow);
  return { start, end: addDays(start, 6) };
}

export function gamesForTeam(schedule: NbaGame[], team: string, from: string, to: string): NbaGame[] {
  return schedule.filter(
    (g) => g.date >= from && g.date <= to && (g.home === team || g.away === team),
  );
}

export function hasScheduleCoverage(schedule: NbaGame[], from: string, to: string): boolean {
  return schedule.some((g) => g.date >= from && g.date <= to);
}

/**
 * Probability a player plays in a given team game, from season games played vs
 * an estimate of team games so far (max gp among players on that NBA team in the pool).
 */
export function availabilityRate(player: Player, teamGamesPlayed: Record<string, number>): number {
  const status = player.injury?.status;
  if (status === "out" || status === "out-for-season" || status === "suspended") return 0;
  const gp = player.stats.season?.gp ?? 0;
  const tg = teamGamesPlayed[player.nbaTeam] ?? 0;
  let rate = tg > 0 ? Math.min(1, gp / tg) : 0.9;
  if (status === "doubtful") rate *= 0.3;
  else if (status === "questionable") rate *= 0.65;
  else if (status === "day-to-day") rate *= 0.85;
  return Math.max(0, Math.min(1, rate));
}

export function teamGamesPlayedEstimate(players: Player[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of players) {
    const gp = p.stats.season?.gp ?? 0;
    out[p.nbaTeam] = Math.max(out[p.nbaTeam] ?? 0, gp);
  }
  return out;
}

export interface GamesProjection {
  games: number;
  /** "schedule" when based on real schedule data, "estimate" when using league averages. */
  basis: "schedule" | "estimate";
}

/** Expected games a player will play between two dates (inclusive). */
export function projectedGames(
  player: Player,
  schedule: NbaGame[],
  from: string,
  to: string,
  teamGamesPlayed: Record<string, number>,
): GamesProjection {
  const rate = availabilityRate(player, teamGamesPlayed);
  if (hasScheduleCoverage(schedule, from, to)) {
    const n = gamesForTeam(schedule, player.nbaTeam, from, to).length;
    return { games: n * rate, basis: "schedule" };
  }
  const days = Math.max(0, (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1);
  return { games: (days / 7) * AVG_TEAM_GAMES_PER_WEEK * rate, basis: "estimate" };
}

/** Expected games over the rest of the season. */
export function projectedRestOfSeasonGames(
  player: Player,
  teamGamesPlayed: Record<string, number>,
): number {
  const tg = teamGamesPlayed[player.nbaTeam] ?? 0;
  const remaining = Math.max(0, SEASON_GAMES - tg);
  return remaining * availabilityRate(player, teamGamesPlayed);
}
