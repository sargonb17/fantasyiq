import type { CategoryDef, StatKey } from "@/lib/domain/types";
import { categoryWinProb, type Totals } from "./h2h";
import type { LeagueModel } from "./model";
import { positionalReport, type PositionalReport } from "./positions";
import { projectedRestOfSeasonGames } from "./schedule";
import { categoryValue, sumLines } from "./stats";

export interface TradeInput {
  myTeamId: string;
  partnerTeamId: string;
  give: string[]; // my player ids
  get: string[]; // partner player ids
}

export interface CategoryImpact {
  cat: CategoryDef;
  before: number;
  after: number;
  delta: number;
  /** Change in win probability vs an average opponent. */
  winProbBefore: number;
  winProbAfter: number;
  rankBefore?: number;
  rankAfter?: number;
}

export interface SideResult {
  teamId: string;
  h2hBefore: number;
  h2hAfter: number;
  delta: number;
  /** Priority-weighted change in expected category wins (only meaningful for my side). */
  weightedDelta: number;
  categories: CategoryImpact[];
  positionsBefore: PositionalReport;
  positionsAfter: PositionalReport;
  rosterNote?: string;
}

export interface TradeEvaluation {
  input: TradeInput;
  me: SideResult;
  partner: SideResult;
  /** Per-game production gained and lost (sum of per-game lines). */
  gained: Totals;
  lost: Totals;
  gamesGained: number;
  gamesLost: number;
  verdict: "strong-accept" | "accept" | "marginal" | "decline" | "strong-decline";
  summary: string;
  points: string[];
  synthetic: boolean;
}

function catTotals(model: LeagueModel, totals: Totals): Record<string, number> {
  return Object.fromEntries(model.cats.map((c) => [c.id, categoryValue(c, totals)]));
}

function ranksFor(
  model: LeagueModel,
  teamId: string,
  totals: Totals,
  overrides: Map<string, Totals>,
): Record<string, number> | undefined {
  const teams = model.data.teams.filter((t) => t.playerIds.length > 0);
  if (teams.length < 2) return undefined;
  const all = teams.map((t) => ({ id: t.id, totals: t.id === teamId ? totals : overrides.get(t.id) ?? model.streamedTeamTotals(t) }));
  const out: Record<string, number> = {};
  for (const c of model.cats) {
    const sorted = [...all].sort((a, b) => {
      const va = categoryValue(c, a.totals);
      const vb = categoryValue(c, b.totals);
      return c.higherIsBetter ? vb - va : va - vb;
    });
    out[c.id] = sorted.findIndex((t) => t.id === teamId) + 1;
  }
  return out;
}

function sideResult(
  model: LeagueModel,
  teamId: string,
  beforeIds: string[],
  afterIds: string[],
  otherTeamId: string,
  otherAfter: Totals,
  weights: Record<string, number>,
): SideResult {
  const size = beforeIds.length;
  const before = model.totals(model.entries(beforeIds, size, true));
  const after = model.totals(model.entries(afterIds, size, true));
  const others = model.data.teams.filter((t) => t.id !== teamId && t.playerIds.length > 0);
  const synthetic = others.length === 0;
  const cmpBefore = synthetic ? model.comparisonTotals(teamId).totals : others.map((t) => model.streamedTeamTotals(t));
  const cmpAfter = synthetic
    ? cmpBefore
    : others.map((t) => (t.id === otherTeamId ? otherAfter : model.streamedTeamTotals(t)));

  const hb = scoreAgainst(model, before, cmpBefore);
  const ha = scoreAgainst(model, after, cmpAfter);

  const overridesBefore = new Map<string, Totals>();
  const overridesAfter = new Map<string, Totals>([[otherTeamId, otherAfter]]);
  const rb = ranksFor(model, teamId, before, overridesBefore);
  const ra = ranksFor(model, teamId, after, overridesAfter);
  const vb = catTotals(model, before);
  const va = catTotals(model, after);

  let weightedDelta = 0;
  const categories: CategoryImpact[] = model.cats.map((c) => {
    const wpb = hb.perCat[c.id] ?? 0.5;
    const wpa = ha.perCat[c.id] ?? 0.5;
    weightedDelta += (wpa - wpb) * (weights[c.id] ?? 1);
    return {
      cat: c,
      before: vb[c.id],
      after: va[c.id],
      delta: va[c.id] - vb[c.id],
      winProbBefore: wpb,
      winProbAfter: wpa,
      rankBefore: rb?.[c.id],
      rankAfter: ra?.[c.id],
    };
  });

  const playersOf = (ids: string[]) => ids.map((id) => model.player(id)!).filter(Boolean);
  const slots = model.data.settings.rosterSlots;
  let rosterNote: string | undefined;
  if (afterIds.length < beforeIds.length) {
    rosterNote = `Opens ${beforeIds.length - afterIds.length} roster spot(s); the projection fills them with a replacement-level free agent.`;
  } else if (afterIds.length > beforeIds.length) {
    const sorted = [...afterIds].sort((a, b) => model.value(a).total - model.value(b).total);
    const drops = sorted.slice(0, afterIds.length - beforeIds.length).map((id) => model.player(id)?.name ?? id);
    rosterNote = `Requires dropping ${afterIds.length - beforeIds.length} player(s); the projection drops the lowest-value: ${drops.join(", ")}.`;
  }

  return {
    teamId,
    h2hBefore: hb.avgWins,
    h2hAfter: ha.avgWins,
    delta: ha.avgWins - hb.avgWins,
    weightedDelta,
    categories,
    positionsBefore: positionalReport(playersOf(beforeIds), slots),
    positionsAfter: positionalReport(playersOf(afterIds), slots),
    rosterNote,
  };
}

function scoreAgainst(model: LeagueModel, mine: Totals, others: Totals[]) {
  // Inline to allow custom comparison sets.
  const perCat: Record<string, number> = {};
  let sum = 0;
  for (const o of others) {
    for (const c of model.cats) {
      const p = categoryWinProb(c, mine, o);
      perCat[c.id] = (perCat[c.id] ?? 0) + p / others.length;
      sum += p;
    }
  }
  return { avgWins: others.length ? sum / others.length : 0, perCat };
}


export function evaluateTrade(model: LeagueModel, input: TradeInput): TradeEvaluation {
  const my = model.data.teams.find((t) => t.id === input.myTeamId);
  const partner = model.data.teams.find((t) => t.id === input.partnerTeamId);
  if (!my || !partner) throw new Error("Unknown team");

  const myAfter = [...my.playerIds.filter((id) => !input.give.includes(id)), ...input.get];
  const partnerAfter = [...partner.playerIds.filter((id) => !input.get.includes(id)), ...input.give];
  const partnerAfterTotals = model.totals(model.entries(partnerAfter, partner.playerIds.length, true));
  const myAfterTotals = model.totals(model.entries(myAfter, my.playerIds.length, true));

  const meRes = sideResult(model, my.id, my.playerIds, myAfter, partner.id, partnerAfterTotals, model.weights);
  const neutral = Object.fromEntries(model.cats.map((c) => [c.id, 1]));
  const pRes = sideResult(model, partner.id, partner.playerIds, partnerAfter, my.id, myAfterTotals, neutral);

  const keys = model.keys as StatKey[];
  const perGame = (ids: string[]) =>
    sumLines(
      ids.map((id) => model.line(id)).filter((l): l is NonNullable<typeof l> => !!l).map((line) => ({ line, games: 1 })),
      keys,
    );
  const gamesOf = (ids: string[]) =>
    ids.reduce((s, id) => {
      const p = model.player(id);
      return s + (p ? projectedRestOfSeasonGames(p, model.teamGames) : 0);
    }, 0);

  const gained = perGame(input.get);
  const lost = perGame(input.give);
  const gamesGained = gamesOf(input.get);
  const gamesLost = gamesOf(input.give);

  const d = meRes.weightedDelta;
  const verdict: TradeEvaluation["verdict"] =
    d >= 0.35 ? "strong-accept" : d >= 0.1 ? "accept" : d > -0.1 ? "marginal" : d > -0.35 ? "decline" : "strong-decline";

  const { summary, points } = explainTrade(model, meRes, pRes, gamesGained - gamesLost, verdict);
  return {
    input,
    me: meRes,
    partner: pRes,
    gained,
    lost,
    gamesGained,
    gamesLost,
    verdict,
    summary,
    points,
    synthetic: model.otherTeams.length === 0,
  };
}

function explainTrade(
  model: LeagueModel,
  me: SideResult,
  partner: SideResult,
  gamesDiff: number,
  verdict: TradeEvaluation["verdict"],
) {
  const s = model.data.settings;
  const label = (c: CategoryDef) => c.label;
  const up = me.categories.filter((c) => c.winProbAfter - c.winProbBefore >= 0.04).sort((a, b) => (b.winProbAfter - b.winProbBefore) - (a.winProbAfter - a.winProbBefore));
  const down = me.categories.filter((c) => c.winProbAfter - c.winProbBefore <= -0.04).sort((a, b) => (a.winProbAfter - a.winProbBefore) - (b.winProbAfter - b.winProbBefore));
  const pri = new Set([...s.primaryPriorities, ...s.secondaryPriorities]);

  const points: string[] = [];
  const fmtPct = (x: number) => `${x >= 0 ? "+" : ""}${Math.round(x * 100)}%`;
  if (up.length)
    points.push(
      `Improves ${up.map((c) => `${label(c.cat)} (${fmtPct(c.winProbAfter - c.winProbBefore)} weekly win odds)`).join(", ")}.`,
    );
  if (down.length)
    points.push(
      `Costs you in ${down.map((c) => `${label(c.cat)} (${fmtPct(c.winProbAfter - c.winProbBefore)})`).join(", ")}.`,
    );
  const priHits = down.filter((c) => pri.has(c.cat.id));
  if (priHits.length) points.push(`Note: ${priHits.map((c) => label(c.cat)).join(", ")} ${priHits.length > 1 ? "are" : "is"} one of your priority categories.`);
  const priGains = up.filter((c) => pri.has(c.cat.id));
  if (priGains.length) points.push(`Strengthens priority categories: ${priGains.map((c) => label(c.cat)).join(", ")}.`);
  if (Math.abs(gamesDiff) >= 3)
    points.push(
      `${gamesDiff > 0 ? "Adds" : "Loses"} about ${Math.abs(gamesDiff).toFixed(0)} projected games over the rest of the season (based on games played so far and injury status).`,
    );
  if (me.positionsAfter.unfilled.length > me.positionsBefore.unfilled.length)
    points.push(`Leaves active slot(s) unfillable with healthy players: ${me.positionsAfter.unfilled.join(", ")}.`);
  else if (me.positionsAfter.unfilled.length < me.positionsBefore.unfilled.length)
    points.push("Fixes a positional hole in your active lineup.");
  if (me.rosterNote) points.push(me.rosterNote);
  points.push(
    partner.delta >= 0.05
      ? "By the category model, the other team also comes out ahead, so the deal is plausible for both sides."
      : partner.delta <= -0.15
        ? "By the category model, the other team loses value, so expect resistance unless their needs differ from what their roster suggests."
        : "By the category model, the other team roughly breaks even.",
  );

  const delta = me.delta;
  const head =
    verdict === "strong-accept"
      ? "Clear improvement for your team."
      : verdict === "accept"
        ? "Improves your team."
        : verdict === "marginal"
          ? "Roughly neutral for your team."
          : verdict === "decline"
            ? "Makes your team slightly worse."
            : "Makes your team meaningfully worse.";
  const summary = `${head} Expected categories won per week vs ${model.otherTeams.length ? "your league" : "an average team"}: ${me.h2hBefore.toFixed(2)} → ${me.h2hAfter.toFixed(2)} (${delta >= 0 ? "+" : ""}${delta.toFixed(2)} of ${model.cats.length}).`;
  return { summary, points };
}
