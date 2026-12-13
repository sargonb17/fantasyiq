import type { CategoryDef, StatKey } from "@/lib/domain/types";
import { categoryValue } from "./stats";

/**
 * Weekly volatility model: approximate standard deviation of a team's weekly
 * category total as a fraction of the total (counting stats), or an absolute
 * sd (percentages). These are reasonable defaults for 10-man active lineups
 * and only affect win *probabilities*, not which side is ahead.
 */
const COUNTING_CV: Record<string, number> = {
  pts: 0.1,
  reb: 0.1,
  ast: 0.13,
  stl: 0.22,
  blk: 0.28,
  tpm: 0.18,
  tov: 0.15,
  oreb: 0.2,
  dreb: 0.12,
  fgm: 0.1,
  ftm: 0.18,
  tpa: 0.15,
};
const PCT_SD: Record<string, number> = { fg_pct: 0.018, ft_pct: 0.035, tp_pct: 0.03 };

/** Standard normal CDF (Abramowitz–Stegun approximation). */
export function normCdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p =
    d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}

export type Totals = Partial<Record<StatKey, number>>;

/**
 * Probability that side A beats side B in a category, given projected weekly
 * totals. `scale` shrinks the volatility when part of the week is already final.
 */
export function categoryWinProb(
  cat: CategoryDef,
  a: Totals,
  b: Totals,
  scale = 1,
): number {
  const va = categoryValue(cat, a);
  const vb = categoryValue(cat, b);
  let sd: number;
  if (cat.kind === "percentage") {
    sd = Math.SQRT2 * (PCT_SD[cat.id] ?? 0.025);
  } else {
    const cv = COUNTING_CV[cat.stat!] ?? 0.15;
    sd = Math.sqrt((va * cv) ** 2 + (vb * cv) ** 2);
  }
  sd *= scale;
  const diff = cat.higherIsBetter ? va - vb : vb - va;
  if (sd < 1e-9) return diff > 0 ? 1 : diff < 0 ? 0 : 0.5;
  return normCdf(diff / sd);
}

/** Expected number of categories A wins against B (ties counted as half). */
export function expectedCategoryWins(cats: CategoryDef[], a: Totals, b: Totals, scale = 1) {
  const perCat: Record<string, number> = {};
  let total = 0;
  for (const c of cats) {
    const p = categoryWinProb(c, a, b, scale);
    perCat[c.id] = p;
    total += p;
  }
  return { total, perCat };
}

/**
 * Average expected categories won against every other team in the league.
 * This is the core metric for judging roster moves in H2H category leagues.
 */
export function leagueH2HScore(
  cats: CategoryDef[],
  mine: Totals,
  others: Totals[],
): { avgWins: number; perCat: Record<string, number> } {
  if (others.length === 0) return { avgWins: 0, perCat: {} };
  const perCat: Record<string, number> = {};
  let sum = 0;
  for (const o of others) {
    const r = expectedCategoryWins(cats, mine, o);
    sum += r.total;
    for (const [k, v] of Object.entries(r.perCat)) perCat[k] = (perCat[k] ?? 0) + v / others.length;
  }
  return { avgWins: sum / others.length, perCat };
}
