import type { CategoryDef, Player, StatLine, StatWindow } from "@/lib/domain/types";
import { getLine, statOf } from "./stats";

/** Baseline distribution of per-game category production across a player pool. */
export interface PoolBaseline {
  /** For counting cats: mean & sd of per-game value. For percentage cats: pool pct, and mean/sd of volume-weighted impact. */
  byCat: Record<string, { mean: number; sd: number; poolPct?: number }>;
  size: number;
}

/** Minimum minutes per game for a player to count toward the baseline pool. */
const MIN_MPG = 12;

function meanSd(values: number[]) {
  if (values.length === 0) return { mean: 0, sd: 1 };
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  return { mean, sd: Math.sqrt(variance) || 1 };
}

/**
 * Per-game "raw value" of a line for one category. Percentage categories are
 * converted to volume-weighted impact relative to the pool percentage, so a
 * 50% shooter on 20 FGA counts more than one on 4 FGA.
 */
export function rawCatValue(cat: CategoryDef, line: StatLine, poolPct = 0): number {
  if (cat.kind === "percentage") {
    const m = statOf(line, cat.makes!);
    const a = statOf(line, cat.attempts!);
    return m - poolPct * a;
  }
  return statOf(line, cat.stat!);
}

/**
 * Build the baseline from a pool of players. To mirror the fantasy-relevant
 * population, the pool is the top `limit` players by minutes (default: all
 * rostered spots in the league plus a buffer).
 */
export function buildBaseline(
  players: Player[],
  cats: CategoryDef[],
  window: StatWindow,
  limit = 150,
): PoolBaseline {
  const lines = players
    .map((p) => getLine(p, window))
    .filter((l): l is StatLine => !!l && l.gp > 0 && l.min >= MIN_MPG)
    .sort((a, b) => b.min - a.min)
    .slice(0, limit);
  // If too few players clear the minutes bar (e.g. only my roster entered), use everyone with stats.
  const pool =
    lines.length >= 8
      ? lines
      : players.map((p) => getLine(p, window)).filter((l): l is StatLine => !!l && l.gp > 0);

  const byCat: PoolBaseline["byCat"] = {};
  for (const cat of cats) {
    if (cat.kind === "percentage") {
      const m = pool.reduce((s, l) => s + statOf(l, cat.makes!), 0);
      const a = pool.reduce((s, l) => s + statOf(l, cat.attempts!), 0);
      const poolPct = a > 0 ? m / a : 0;
      const { mean, sd } = meanSd(pool.map((l) => rawCatValue(cat, l, poolPct)));
      byCat[cat.id] = { mean, sd, poolPct };
    } else {
      byCat[cat.id] = meanSd(pool.map((l) => rawCatValue(cat, l)));
    }
  }
  return { byCat, size: pool.length };
}

export interface PlayerValue {
  playerId: string;
  z: Record<string, number>;
  total: number;
  /** Priority-weighted total. */
  weighted: number;
}

export function playerZ(
  line: StatLine | undefined,
  cats: CategoryDef[],
  base: PoolBaseline,
): Record<string, number> {
  const z: Record<string, number> = {};
  for (const cat of cats) {
    const b = base.byCat[cat.id];
    if (!line || !b) {
      z[cat.id] = 0;
      continue;
    }
    const raw = rawCatValue(cat, line, b.poolPct);
    let v = (raw - b.mean) / b.sd;
    if (!cat.higherIsBetter) v = -v;
    z[cat.id] = Math.round(v * 100) / 100;
  }
  return z;
}

export function categoryWeights(
  cats: CategoryDef[],
  primary: string[],
  secondary: string[],
  needs?: Record<string, number>,
): Record<string, number> {
  const w: Record<string, number> = {};
  for (const c of cats) {
    let v = 1;
    if (primary.includes(c.id)) v = 1.5;
    else if (secondary.includes(c.id)) v = 1.25;
    if (needs?.[c.id] !== undefined) v *= needs[c.id];
    w[c.id] = v;
  }
  return w;
}

export function valuePlayer(
  player: Player,
  window: StatWindow,
  cats: CategoryDef[],
  base: PoolBaseline,
  weights: Record<string, number>,
): PlayerValue {
  const z = playerZ(getLine(player, window), cats, base);
  let total = 0;
  let weighted = 0;
  for (const c of cats) {
    total += z[c.id];
    weighted += z[c.id] * (weights[c.id] ?? 1);
  }
  return {
    playerId: player.id,
    z,
    total: Math.round(total * 100) / 100,
    weighted: Math.round(weighted * 100) / 100,
  };
}

/** Blend multiple windows (recent form + season) into one line, weighting only windows that exist. */
export function blendedLine(
  player: Player,
  weights: Partial<Record<StatWindow, number>> = { season: 0.45, l30: 0.2, l14: 0.2, l7: 0.15 },
): StatLine | undefined {
  const parts = (Object.keys(weights) as StatWindow[])
    .map((w) => ({ line: player.stats[w], w: weights[w]! }))
    .filter((p): p is { line: StatLine; w: number } => !!p.line && p.line.gp > 0);
  if (parts.length === 0) return undefined;
  const totalW = parts.reduce((s, p) => s + p.w, 0);
  const out = { ...parts[0].line };
  for (const key of Object.keys(out) as (keyof StatLine)[]) {
    if (key === "gp") continue;
    const v = parts.reduce((s, p) => s + ((p.line[key] as number | undefined) ?? 0) * p.w, 0) / totalW;
    (out[key] as number) = Math.round(v * 100) / 100;
  }
  out.gp = player.stats.season?.gp ?? parts[0].line.gp;
  return out;
}
