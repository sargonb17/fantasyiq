import type { CategoryDef } from "@/lib/domain/types";
import type { LeagueModel } from "./model";
import { categoryValue } from "./stats";

export interface CategoryStanding {
  cat: CategoryDef;
  value: number;
  /** 1 = best. Undefined when there are no other teams to rank against. */
  rank?: number;
  teams: number;
  /** Expected win probability vs an average league opponent. */
  winProb: number;
  /** Team-level z-like score: sum of player z in this category. */
  zSum: number;
  label: "strength" | "weakness" | "neutral";
  /** Surplus = clearly ahead of the league; production here is the most tradeable. */
  surplus: boolean;
}

export interface PlayerRosterValue {
  playerId: string;
  /** Drop in expected weekly category wins if this player were replaced by a replacement-level free agent. */
  marginalWins: number;
  totalZ: number;
  /** Share of positive z coming from surplus categories (0..1). */
  surplusShare: number;
  /** Positive z in categories where the team is weak or that are priorities. */
  needContribution: number;
  tag: "protect" | "core" | "expendable" | "neutral";
  reasons: string[];
}

export interface RosterAnalysis {
  categories: CategoryStanding[];
  strengths: CategoryStanding[];
  weaknesses: CategoryStanding[];
  surplusCats: string[];
  players: PlayerRosterValue[];
  h2hAvgWins: number;
  synthetic: boolean;
  redundancy: { catIds: string[]; playerIds: string[]; note: string }[];
}

export function analyzeRoster(model: LeagueModel, teamId?: string): RosterAnalysis | undefined {
  const team = teamId ? model.data.teams.find((t) => t.id === teamId) : model.myTeam;
  if (!team || team.playerIds.length === 0) return undefined;
  const s = model.data.settings;
  const totals = model.teamTotals(team);
  const h2h = model.h2h(totals, team.id);
  const ranks = model.categoryRanks()[team.id] ?? {};
  const teamCount = model.data.teams.filter((t) => t.playerIds.length > 0).length;

  const categories: CategoryStanding[] = model.cats.map((cat) => {
    const zSum = team.playerIds.reduce((sum, id) => sum + (model.value(id).z[cat.id] ?? 0), 0);
    const winProb = h2h.perCat[cat.id] ?? 0.5;
    const rank = teamCount > 1 ? ranks[cat.id] : undefined;
    let label: CategoryStanding["label"] = "neutral";
    if (winProb >= 0.62) label = "strength";
    else if (winProb <= 0.4) label = "weakness";
    const surplus = winProb >= 0.8 || (rank === 1 && winProb >= 0.7);
    return {
      cat,
      value: categoryValue(cat, totals),
      rank,
      teams: teamCount,
      winProb,
      zSum: Math.round(zSum * 100) / 100,
      label,
      surplus,
    };
  });

  const surplusCats = categories.filter((c) => c.surplus).map((c) => c.cat.id);
  const weakCats = categories.filter((c) => c.label === "weakness").map((c) => c.cat.id);
  const priority = new Set([...s.primaryPriorities, ...s.secondaryPriorities]);

  // Marginal value: expected category wins lost if this player is replaced by a replacement-level FA.
  const baseScore = h2h.avgWins;
  const size = team.playerIds.length;
  const players: PlayerRosterValue[] = team.playerIds.map((id) => {
    const without = team.playerIds.filter((p) => p !== id);
    const t = model.totals(model.entries(without, size));
    const marginalWins = Math.round((baseScore - model.h2h(t, team.id).avgWins) * 1000) / 1000;
    const v = model.value(id);
    const pos = Object.entries(v.z).filter(([, z]) => z > 0);
    const posSum = pos.reduce((a, [, z]) => a + z, 0);
    const surplusShare =
      posSum > 0 ? pos.filter(([c]) => surplusCats.includes(c)).reduce((a, [, z]) => a + z, 0) / posSum : 0;
    const needContribution = pos
      .filter(([c]) => weakCats.includes(c) || priority.has(c))
      .reduce((a, [, z]) => a + z, 0);
    return {
      playerId: id,
      marginalWins,
      totalZ: v.total,
      surplusShare: Math.round(surplusShare * 100) / 100,
      needContribution: Math.round(needContribution * 100) / 100,
      tag: "neutral",
      reasons: [],
    };
  });

  // Tagging, relative to this roster.
  const sorted = [...players].sort((a, b) => b.marginalWins - a.marginalWins);
  const n = sorted.length;
  const catLabel = (id: string) => model.cats.find((c) => c.id === id)?.label ?? id;
  sorted.forEach((pv, i) => {
    const v = model.value(pv.playerId);
    const topCats = Object.entries(v.z)
      .filter(([, z]) => z >= 0.75)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([c]) => catLabel(c));
    if (i < Math.max(2, Math.ceil(n * 0.2)) && pv.marginalWins > 0) {
      pv.tag = "protect";
      pv.reasons.push(`Among your most impactful players (${pv.marginalWins.toFixed(2)} expected category wins/week over a replacement).`);
      if (pv.needContribution > 1) pv.reasons.push("Drives categories you prioritize or are thin in.");
    } else if (i >= n - Math.max(2, Math.ceil(n * 0.25)) || pv.marginalWins < 0) {
      pv.tag = "expendable";
      pv.reasons.push(
        pv.marginalWins <= 0.05
          ? "Barely moves your weekly category outcomes compared with a waiver replacement."
          : "Lowest impact on your weekly category outcomes on this roster.",
      );
    } else if (pv.surplusShare >= 0.6 && pv.needContribution < 0.5) {
      pv.tag = "expendable";
      pv.reasons.push("Most of this player's value lands in categories you already win comfortably — useful trade currency.");
    } else {
      pv.tag = "core";
    }
    if (topCats.length) pv.reasons.push(`Category strengths: ${topCats.join(", ")}.`);
  });

  // Redundancy: several players whose primary value overlaps in a surplus category.
  const redundancy: RosterAnalysis["redundancy"] = [];
  for (const catId of surplusCats) {
    const heavy = team.playerIds.filter((id) => (model.value(id).z[catId] ?? 0) >= 1);
    if (heavy.length >= 3) {
      redundancy.push({
        catIds: [catId],
        playerIds: heavy,
        note: `${heavy.length} players are well above average in ${catLabel(catId)}, a category you already project to win most weeks. One of them can likely be moved without losing ${catLabel(catId)}.`,
      });
    }
  }

  return {
    categories,
    strengths: categories.filter((c) => c.label === "strength").sort((a, b) => b.winProb - a.winProb),
    weaknesses: categories.filter((c) => c.label === "weakness").sort((a, b) => a.winProb - b.winProb),
    surplusCats,
    players,
    h2hAvgWins: h2h.avgWins,
    synthetic: h2h.synthetic,
    redundancy,
  };
}
