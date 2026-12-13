import type { CategoryDef, FantasyTeam } from "@/lib/domain/types";
import type { LeagueModel } from "./model";
import { analyzeRoster } from "./roster";
import { evaluateTrade, type TradeEvaluation } from "./trade";

export interface TeamFit {
  team: FantasyTeam;
  /** Categories where they are strong and I am weak. */
  theyCanOffer: CategoryDef[];
  /** Categories where I am strong and they are weak. */
  iCanOffer: CategoryDef[];
  compatibility: number;
}

export interface TradeIdea {
  partner: FantasyTeam;
  give: string[];
  get: string[];
  evaluation: TradeEvaluation;
  rationale: string[];
  score: number;
}

export interface FinderOptions {
  maxPerSide?: 1 | 2 | 3;
  candidatesPerSide?: number;
  limit?: number;
  /** Players I don't want to trade away. */
  untouchable?: string[];
}

function catStrength(model: LeagueModel, teamId: string) {
  const a = analyzeRoster(model, teamId);
  const strong = new Set(a?.categories.filter((c) => c.winProb >= 0.6).map((c) => c.cat.id));
  const weak = new Set(a?.categories.filter((c) => c.winProb <= 0.42).map((c) => c.cat.id));
  return { strong, weak, analysis: a };
}

export function teamFits(model: LeagueModel): TeamFit[] {
  const me = model.myTeam;
  if (!me) return [];
  const mine = catStrength(model, me.id);
  return model.otherTeams
    .map((team) => {
      const theirs = catStrength(model, team.id);
      const theyCanOffer = model.cats.filter((c) => theirs.strong.has(c.id) && mine.weak.has(c.id));
      const iCanOffer = model.cats.filter((c) => mine.strong.has(c.id) && theirs.weak.has(c.id));
      return {
        team,
        theyCanOffer,
        iCanOffer,
        compatibility: Math.min(theyCanOffer.length, iCanOffer.length) * 2 + theyCanOffer.length + iCanOffer.length,
      };
    })
    .sort((a, b) => b.compatibility - a.compatibility);
}

function combos<T>(items: T[], k: number): T[][] {
  if (k === 1) return items.map((i) => [i]);
  const out: T[][] = [];
  items.forEach((item, i) => {
    for (const rest of combos(items.slice(i + 1), k - 1)) out.push([item, ...rest]);
  });
  return out;
}

/**
 * Scan every team and propose packages that improve my expected weekly
 * category wins while leaving the partner neutral or better, by the same model.
 * This estimates compatibility from roster composition only; it cannot know a
 * manager's actual preferences.
 */
export function findTrades(model: LeagueModel, opts: FinderOptions = {}): TradeIdea[] {
  const me = model.myTeam;
  if (!me || model.otherTeams.length === 0) return [];
  const maxPer = opts.maxPerSide ?? 2;
  const K = opts.candidatesPerSide ?? 6;
  const mine = catStrength(model, me.id);
  const untouchable = new Set(opts.untouchable ?? []);
  const label = (id: string) => model.cats.find((c) => c.id === id)?.label ?? id;

  const ideas: TradeIdea[] = [];
  for (const partner of model.otherTeams) {
    const theirs = catStrength(model, partner.id);
    const needScore = (id: string, needs: Set<string>, surplus: Set<string>) => {
      const z = model.value(id).z;
      let s = 0;
      for (const c of model.cats) {
        const w = needs.has(c.id) ? 1.6 : surplus.has(c.id) ? 0.4 : 1;
        s += z[c.id] * w * (model.weights[c.id] ?? 1);
      }
      return s;
    };
    // Their players that help my weak categories.
    const targets = partner.playerIds
      .filter((id) => model.line(id))
      .sort((a, b) => needScore(b, mine.weak, mine.strong) - needScore(a, mine.weak, mine.strong))
      .slice(0, K);
    // My players that help their weak categories, preferring value from my surplus.
    const assets = me.playerIds
      .filter((id) => model.line(id) && !untouchable.has(id))
      .sort((a, b) => needScore(b, theirs.weak, theirs.strong) - needScore(a, theirs.weak, theirs.strong))
      .slice(0, K);

    const shapes: [number, number][] = [[1, 1]];
    if (maxPer >= 2) shapes.push([2, 1], [1, 2], [2, 2]);
    if (maxPer >= 3) shapes.push([3, 2], [2, 3]);
    const seen = new Set<string>();
    for (const [g, r] of shapes) {
      for (const give of combos(assets, g)) {
        for (const get of combos(targets, r)) {
          const key = give.join(",") + "|" + get.join(",");
          if (seen.has(key)) continue;
          seen.add(key);
          // Quick fairness pre-filter on total value to skip lopsided offers.
          const gv = give.reduce((s, id) => s + model.value(id).total, 0);
          const rv = get.reduce((s, id) => s + model.value(id).total, 0);
          if (rv - gv > 4) continue;
          const ev = evaluateTrade(model, { myTeamId: me.id, partnerTeamId: partner.id, give, get });
          if (ev.me.weightedDelta < 0.08 || ev.partner.delta < -0.05) continue;
          const score = Math.min(ev.me.weightedDelta, ev.partner.delta + 0.3) + ev.me.weightedDelta * 0.5;
          const myGains = ev.me.categories.filter((c) => c.winProbAfter - c.winProbBefore >= 0.05).map((c) => c.cat.id);
          const theirGains = ev.partner.categories.filter((c) => c.winProbAfter - c.winProbBefore >= 0.05).map((c) => c.cat.id);
          const rationale = [
            myGains.length
              ? `You gain in ${myGains.map(label).join(", ")}${myGains.some((c) => mine.weak.has(c)) ? ", where your roster is currently thin" : ""}.`
              : "Small across-the-board gain for you.",
            theirGains.length
              ? `${partner.name} gains in ${theirGains.map(label).join(", ")}${theirGains.some((c) => theirs.weak.has(c)) ? " — categories their roster lacks" : ""}.`
              : `${partner.name} roughly breaks even by the category model.`,
          ];
          ideas.push({ partner, give, get, evaluation: ev, rationale, score });
        }
      }
    }
  }
  ideas.sort((a, b) => b.score - a.score);
  // Diversify: at most 3 ideas per partner and avoid repeating the same target too often.
  const perPartner = new Map<string, number>();
  const perTarget = new Map<string, number>();
  const perGiven = new Map<string, number>();
  const out: TradeIdea[] = [];
  for (const idea of ideas) {
    const pc = perPartner.get(idea.partner.id) ?? 0;
    const tk = idea.get.join(",");
    const tc = perTarget.get(tk) ?? 0;
    if (pc >= 3 || tc >= 2) continue;
    // Don't let one of my players dominate the list.
    if (idea.give.some((id) => (perGiven.get(id) ?? 0) >= 4)) continue;
    perPartner.set(idea.partner.id, pc + 1);
    perTarget.set(tk, tc + 1);
    for (const id of idea.give) perGiven.set(id, (perGiven.get(id) ?? 0) + 1);
    out.push(idea);
    if (out.length >= (opts.limit ?? 12)) break;
  }
  return out;
}
