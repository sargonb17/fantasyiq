import { EMPTY_LINE } from "@/lib/domain/defaults";
import type {
  CategoryDef,
  GameLogEntry,
  Player,
  StatKey,
  StatLine,
  StatWindow,
} from "@/lib/domain/types";

const SUM_KEYS: (keyof GameLogEntry & keyof StatLine)[] = [
  "min",
  "pts",
  "reb",
  "ast",
  "stl",
  "blk",
  "tov",
  "tpm",
  "fgm",
  "fga",
  "ftm",
  "fta",
];

function round(n: number, d = 2) {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

/** Average a list of game log entries into a per-game StatLine. */
export function averageGames(games: GameLogEntry[]): StatLine | undefined {
  if (games.length === 0) return undefined;
  const line: StatLine = { ...EMPTY_LINE, gp: games.length };
  for (const g of games) {
    for (const k of SUM_KEYS) line[k] += g[k] ?? 0;
  }
  for (const k of SUM_KEYS) line[k] = round(line[k] / games.length);
  return line;
}

function daysBetween(a: string, b: string) {
  return (Date.parse(b) - Date.parse(a)) / 86_400_000;
}

/**
 * Derive season / L7 / L14 / L30 averages from a game log. Windows are calendar
 * windows ending at `asOf` (like Yahoo's "last 7 days"), not last-N-games.
 */
export function windowsFromGameLog(
  log: GameLogEntry[],
  asOf: string,
): Partial<Record<StatWindow, StatLine>> {
  const played = log.filter((g) => g.min > 0 && g.date <= asOf);
  const within = (days: number) => played.filter((g) => daysBetween(g.date, asOf) < days);
  const out: Partial<Record<StatWindow, StatLine>> = {};
  const season = averageGames(played);
  if (season) out.season = season;
  const l30 = averageGames(within(30));
  if (l30) out.l30 = l30;
  const l14 = averageGames(within(14));
  if (l14) out.l14 = l14;
  const l7 = averageGames(within(7));
  if (l7) out.l7 = l7;
  return out;
}

/** Get a player's line for a window, optionally falling back to the season line. */
export function getLine(
  player: Player,
  window: StatWindow,
  fallback = true,
): StatLine | undefined {
  return player.stats[window] ?? (fallback ? player.stats.season : undefined);
}

export function statOf(line: StatLine, key: StatKey): number {
  return (line[key as keyof StatLine] as number | undefined) ?? 0;
}

/** Value of a category given raw totals (sums for counting stats, makes/attempts for percentages). */
export function categoryValue(cat: CategoryDef, totals: Partial<Record<StatKey, number>>): number {
  if (cat.kind === "percentage") {
    const m = totals[cat.makes!] ?? 0;
    const a = totals[cat.attempts!] ?? 0;
    return a > 0 ? m / a : 0;
  }
  return totals[cat.stat!] ?? 0;
}

export function formatCategory(cat: CategoryDef, value: number): string {
  if (cat.kind === "percentage") return value > 0 ? value.toFixed(3).replace(/^0/, "") : "—";
  if (Math.abs(value) >= 100) return value.toFixed(0);
  return value.toFixed(1);
}

/** All raw stat keys a set of categories depends on. */
export function statKeysFor(cats: CategoryDef[]): StatKey[] {
  const keys = new Set<StatKey>();
  for (const c of cats) {
    if (c.kind === "percentage") {
      keys.add(c.makes!);
      keys.add(c.attempts!);
    } else keys.add(c.stat!);
  }
  return [...keys];
}

/** Sum per-game lines, each multiplied by a games count, into raw totals. */
export function sumLines(
  entries: { line: StatLine; games: number }[],
  keys: StatKey[],
): Partial<Record<StatKey, number>> {
  const totals: Partial<Record<StatKey, number>> = {};
  for (const k of keys) totals[k] = 0;
  for (const { line, games } of entries) {
    for (const k of keys) totals[k] = (totals[k] ?? 0) + statOf(line, k) * games;
  }
  return totals;
}

export function minutesTrend(player: Player): number | undefined {
  const s = player.stats.season;
  const r = player.stats.l14 ?? player.stats.l7;
  if (!s || !r) return undefined;
  return round(r.min - s.min, 1);
}

export const isUnavailable = (p: Player) =>
  p.injury?.status === "out" ||
  p.injury?.status === "out-for-season" ||
  p.injury?.status === "suspended";
