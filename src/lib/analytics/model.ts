import type {
  CategoryDef,
  FantasyTeam,
  LeagueSettings,
  Matchup,
  NbaGame,
  Player,
  StandingRow,
  StatLine,
  StatWindow,
} from "@/lib/domain/types";
import { leagueH2HScore, type Totals } from "./h2h";
import {
  AVG_TEAM_GAMES_PER_WEEK,
  availabilityRate,
  teamGamesPlayedEstimate,
} from "./schedule";
import { categoryValue, getLine, statKeysFor, sumLines } from "./stats";
import {
  blendedLine,
  buildBaseline,
  categoryWeights,
  playerZ,
  type PlayerValue,
  type PoolBaseline,
} from "./valuation";

export interface LeagueData {
  settings: LeagueSettings;
  players: Record<string, Player>;
  teams: FantasyTeam[];
  standings: StandingRow[];
  matchup?: Matchup;
  schedule: NbaGame[];
}

export type ModelWindow = StatWindow | "blend";

export interface RosterEntry {
  playerId: string | null; // null = replacement-level free agent
  line: StatLine | undefined;
  games: number;
}

/**
 * LeagueModel precomputes per-player lines and values for one stat window and
 * exposes team-level category projections used by every analyzer.
 *
 * Team strength is measured per "standard week": each healthy player's
 * per-game line × (3.5 team games × their availability rate). This keeps
 * roster comparisons schedule-neutral; the matchup simulator uses the real
 * schedule when it is available.
 */
export class LeagueModel {
  readonly cats: CategoryDef[];
  readonly keys: ReturnType<typeof statKeysFor>;
  readonly base: PoolBaseline;
  readonly weights: Record<string, number>;
  readonly teamGames: Record<string, number>;
  private lineCache = new Map<string, StatLine | undefined>();
  private valueCache = new Map<string, PlayerValue>();
  readonly myTeam: FantasyTeam | undefined;
  readonly otherTeams: FantasyTeam[];
  readonly freeAgents: Player[];
  readonly allPlayers: Player[];
  readonly replacementLine: StatLine | undefined;

  constructor(
    readonly data: LeagueData,
    readonly window: ModelWindow = "season",
  ) {
    const s = data.settings;
    this.cats = s.categories;
    this.keys = statKeysFor(this.cats);
    this.allPlayers = Object.values(data.players);
    const rostered = new Set(data.teams.flatMap((t) => t.playerIds));
    this.freeAgents = this.allPlayers.filter((p) => !rostered.has(p.id));
    this.myTeam = data.teams.find((t) => t.isMine);
    this.otherTeams = data.teams.filter((t) => !t.isMine && t.playerIds.length > 0);
    const baseWindow: StatWindow = window === "blend" ? "season" : window;
    const rosterSize = s.rosterSlots.reduce((n, r) => n + r.count, 0) || 13;
    this.base = buildBaseline(this.allPlayers, this.cats, baseWindow, s.teamCount * rosterSize + 30);
    this.weights = categoryWeights(this.cats, s.primaryPriorities, s.secondaryPriorities);
    this.teamGames = teamGamesPlayedEstimate(this.allPlayers);

    // Replacement level = average of the best 5 free agents (or a below-average pool player).
    const faVals = this.freeAgents
      .filter((p) => this.line(p.id) && availabilityRate(p, this.teamGames) > 0)
      .map((p) => this.value(p.id))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
    if (faVals.length > 0) {
      const lines = faVals.map((v) => this.line(v.playerId)!);
      this.replacementLine = averageLines(lines);
    }
  }

  player(id: string): Player | undefined {
    return this.data.players[id];
  }

  line(id: string): StatLine | undefined {
    if (!this.lineCache.has(id)) {
      const p = this.data.players[id];
      const l = !p ? undefined : this.window === "blend" ? blendedLine(p) : getLine(p, this.window);
      this.lineCache.set(id, l);
    }
    return this.lineCache.get(id);
  }

  value(id: string): PlayerValue {
    let v = this.valueCache.get(id);
    if (!v) {
      const z = playerZ(this.line(id), this.cats, this.base);
      let total = 0;
      let weighted = 0;
      for (const c of this.cats) {
        total += z[c.id];
        weighted += z[c.id] * (this.weights[c.id] ?? 1);
      }
      v = { playerId: id, z, total: round2(total), weighted: round2(weighted) };
      this.valueCache.set(id, v);
    }
    return v;
  }

  weeklyGames(id: string): number {
    const p = this.data.players[id];
    if (!p) return 0;
    return AVG_TEAM_GAMES_PER_WEEK * availabilityRate(p, this.teamGames);
  }

  /** Roster entries for a list of players, optionally normalized to a roster size. */
  /** Total z of the replacement-level line. */
  replacementValue(): number {
    if (!this.replacementLine) return -Infinity;
    const z = playerZ(this.replacementLine, this.cats, this.base);
    return Object.values(z).reduce((a, b) => a + b, 0);
  }

  /**
   * Roster entries for a list of players, optionally normalized to a roster size.
   * With `streamBelowReplacement`, healthy players worse than a replacement-level
   * free agent are swapped for one (as a manager would on waivers), so trades
   * aren't credited for simply dropping a weak player.
   */
  entries(playerIds: string[], targetSize?: number, streamBelowReplacement = false): RosterEntry[] {
    let ids = [...playerIds];
    const dropped: string[] = [];
    if (targetSize !== undefined && ids.length > targetSize) {
      ids.sort((a, b) => this.value(b).total - this.value(a).total);
      dropped.push(...ids.slice(targetSize));
      ids = ids.slice(0, targetSize);
    }
    const out: RosterEntry[] = ids.map((id) => ({
      playerId: id,
      line: this.line(id),
      games: this.line(id) ? this.weeklyGames(id) : 0,
    }));
    if (streamBelowReplacement && this.replacementLine) {
      const rv = this.replacementValue();
      for (const e of out) {
        if (e.playerId && this.value(e.playerId).total < rv) {
          e.line = this.replacementLine;
          e.games = AVG_TEAM_GAMES_PER_WEEK * 0.85;
        }
      }
    }
    if (targetSize !== undefined && this.replacementLine) {
      for (let i = out.length; i < targetSize; i++) {
        out.push({ playerId: null, line: this.replacementLine, games: AVG_TEAM_GAMES_PER_WEEK * 0.85 });
      }
    }
    return out;
  }

  totals(entries: RosterEntry[]): Totals {
    return sumLines(
      entries.filter((e): e is RosterEntry & { line: StatLine } => !!e.line).map((e) => ({ line: e.line, games: e.games })),
      this.keys,
    );
  }

  private teamTotalsCache = new Map<string, Totals>();
  teamTotals(team: FantasyTeam): Totals {
    let t = this.teamTotalsCache.get(team.id);
    if (!t) {
      t = this.totals(this.entries(team.playerIds));
      this.teamTotalsCache.set(team.id, t);
    }
    return t;
  }

  private streamedCache = new Map<string, Totals>();
  /** Team totals with sub-replacement players swapped for waiver-level ones (used by trade tools). */
  streamedTeamTotals(team: FantasyTeam): Totals {
    let t = this.streamedCache.get(team.id);
    if (!t) {
      t = this.totals(this.entries(team.playerIds, team.playerIds.length, true));
      this.streamedCache.set(team.id, t);
    }
    return t;
  }

  /** A synthetic "average team" built from the pool, used when other rosters are unknown. */
  averageTeamTotals(): Totals {
    const rosterSize = Math.max(
      8,
      this.data.settings.rosterSlots.filter((r) => r.slot !== "IL").reduce((n, r) => n + r.count, 0),
    );
    const n = this.data.settings.teamCount * rosterSize;
    const ranked = this.allPlayers
      .filter((p) => this.line(p.id))
      .sort((a, b) => this.value(b.id).total - this.value(a.id).total)
      .slice(0, n);
    if (ranked.length === 0) return {};
    const t = this.totals(this.entries(ranked.map((p) => p.id)));
    const scale = rosterSize / ranked.length;
    const out: Totals = {};
    for (const k of this.keys) out[k] = (t[k] ?? 0) * scale;
    return out;
  }

  /** Opponents to compare against: real league teams, or a synthetic average team. */
  comparisonTotals(excludeTeamId?: string): { totals: Totals[]; synthetic: boolean } {
    const teams = this.data.teams.filter((t) => t.id !== excludeTeamId && t.playerIds.length > 0);
    if (teams.length > 0) return { totals: teams.map((t) => this.teamTotals(t)), synthetic: false };
    const avg = this.averageTeamTotals();
    return { totals: Object.keys(avg).length ? [avg] : [], synthetic: true };
  }

  h2h(totals: Totals, excludeTeamId?: string) {
    const cmp = this.comparisonTotals(excludeTeamId);
    return { ...leagueH2HScore(this.cats, totals, cmp.totals), synthetic: cmp.synthetic };
  }

  /** Rank (1 = best) of every team in each category. */
  private ranksCache?: Record<string, Record<string, number>>;
  categoryRanks(): Record<string, Record<string, number>> {
    if (this.ranksCache) return this.ranksCache;
    const teams = this.data.teams.filter((t) => t.playerIds.length > 0);
    const totals = new Map(teams.map((t) => [t.id, this.teamTotals(t)]));
    const ranks: Record<string, Record<string, number>> = {};
    for (const c of this.cats) {
      const sorted = [...teams].sort((a, b) => {
        const va = categoryValue(c, totals.get(a.id)!);
        const vb = categoryValue(c, totals.get(b.id)!);
        return c.higherIsBetter ? vb - va : va - vb;
      });
      sorted.forEach((t, i) => {
        ranks[t.id] ??= {};
        ranks[t.id][c.id] = i + 1;
      });
    }
    this.ranksCache = ranks;
    return ranks;
  }

  rosterSize(): number {
    return this.data.settings.rosterSlots.reduce((n, r) => n + r.count, 0);
  }
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export function averageLines(lines: StatLine[]): StatLine {
  const out = { ...lines[0] };
  for (const key of Object.keys(out) as (keyof StatLine)[]) {
    const v = lines.reduce((s, l) => s + ((l[key] as number | undefined) ?? 0), 0) / lines.length;
    (out[key] as number) = round2(v);
  }
  return out;
}
