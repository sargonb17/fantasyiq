/**
 * Normalizers for Yahoo Fantasy Sports API v2 JSON (format=json).
 *
 * Yahoo's JSON is a mechanical translation of XML: collections are objects
 * keyed "0", "1", … plus "count", and resources are arrays of single-key
 * objects (sometimes nested arrays). These helpers flatten that shape.
 */
import { ALL_KNOWN_CATEGORIES, normalizeTeamAbbr } from "@/lib/domain/defaults";
import type {
  CategoryDef,
  FantasyTeam,
  InjuryInfo,
  InjuryStatus,
  LeagueFormat,
  Matchup,
  Player,
  Position,
  RosterSlot,
  StandingRow,
  StatKey,
  StatLine,
} from "@/lib/domain/types";

type Json = Record<string, unknown>;

/** Merge an array of single-key objects (possibly nested arrays) into one object. */
export function yflat(v: unknown): Json {
  const out: Json = {};
  const visit = (x: unknown) => {
    if (Array.isArray(x)) x.forEach(visit);
    else if (x && typeof x === "object") Object.assign(out, x);
  };
  visit(v);
  return out;
}

/** Iterate a Yahoo collection object ({"0": {...}, "1": {...}, count: n}). */
export function ycoll<T = Json>(coll: unknown, itemKey: string): T[] {
  if (!coll || typeof coll !== "object") return [];
  const out: T[] = [];
  for (const [k, v] of Object.entries(coll as Json)) {
    if (k === "count" || !/^\d+$/.test(k)) continue;
    const item = (v as Json)?.[itemKey];
    if (item !== undefined) out.push(item as T);
  }
  return out;
}

/** Yahoo NBA stat ids → our raw stat keys. */
export const YAHOO_STAT_KEYS: Record<string, StatKey | "gp" | "min"> = {
  "0": "gp",
  "2": "min",
  "3": "fga",
  "4": "fgm",
  "6": "fta",
  "7": "ftm",
  "9": "tpa",
  "10": "tpm",
  "12": "pts",
  "13": "oreb",
  "14": "dreb",
  "15": "reb",
  "16": "ast",
  "17": "stl",
  "18": "blk",
  "19": "tov",
  "21": "pf",
};
/** Composite display stats like FGM/FGA "123/260". */
export const YAHOO_COMPOSITE: Record<string, [StatKey, StatKey]> = {
  "9004003": ["fgm", "fga"],
  "9007006": ["ftm", "fta"],
  "10009": ["tpm", "tpa"],
};

const DISPLAY_TO_CAT: Record<string, string> = {
  "FG%": "fg_pct",
  "FT%": "ft_pct",
  "3PTM": "tpm",
  "3PM": "tpm",
  PTS: "pts",
  REB: "reb",
  AST: "ast",
  ST: "stl",
  STL: "stl",
  BLK: "blk",
  TO: "tov",
  OREB: "oreb",
  DREB: "dreb",
  "3PT%": "tp_pct",
  "3PTA": "tpa",
  FGM: "fgm",
  FTM: "ftm",
};

export interface ParsedSettings {
  name: string;
  numTeams: number;
  format: LeagueFormat;
  categories: CategoryDef[];
  unsupportedCategories: string[];
  rosterSlots: RosterSlot[];
  season: string;
  currentWeek?: number;
}

export function parseLeagueSettings(json: Json): ParsedSettings {
  const league = (json.fantasy_content as Json).league as unknown[];
  const meta = yflat(league[0]);
  const settings = yflat(((league[1] as Json).settings as unknown[]) ?? []);
  const statCats = ((settings.stat_categories as Json)?.stats as { stat: Json }[]) ?? [];
  const categories: CategoryDef[] = [];
  const unsupported: string[] = [];
  for (const { stat } of statCats) {
    if (String(stat.is_only_display_stat ?? "0") === "1") continue;
    if (stat.enabled !== undefined && String(stat.enabled) !== "1") continue;
    const disp = String(stat.display_name ?? stat.abbr ?? stat.name ?? "");
    const catId = DISPLAY_TO_CAT[disp.toUpperCase()];
    const def = ALL_KNOWN_CATEGORIES.find((c) => c.id === catId);
    if (def) categories.push(def);
    else unsupported.push(disp);
  }
  const rosterPositions = ((settings.roster_positions as { roster_position: Json }[]) ?? []).map((r) => r.roster_position);
  const rosterSlots: RosterSlot[] = rosterPositions.map((r) => {
    const pos = String(r.position);
    const count = Number(r.count ?? 1);
    const eligible: RosterSlot["eligible"] =
      pos === "G" ? ["PG", "SG"] : pos === "F" ? ["SF", "PF"] : (["PG", "SG", "SF", "PF", "C"] as string[]).includes(pos) ? [pos as Position] : "any";
    const active = !["BN", "IL", "IL+", "IR"].includes(pos);
    return { slot: pos === "Util" ? "UTIL" : pos, count, eligible, active };
  });
  const scoring = String(settings.scoring_type ?? meta.scoring_type ?? "head");
  const format: LeagueFormat = scoring === "roto" ? "roto" : scoring === "headone" ? "h2h-most-categories" : "h2h-categories";
  const seasonYear = Number(meta.season ?? new Date().getFullYear());
  return {
    name: String(meta.name ?? "Yahoo league"),
    numTeams: Number(meta.num_teams ?? 0),
    format,
    categories,
    unsupportedCategories: unsupported,
    rosterSlots,
    season: `${seasonYear}-${String((seasonYear + 1) % 100).padStart(2, "0")}`,
    currentWeek: meta.current_week !== undefined ? Number(meta.current_week) : undefined,
  };
}

export function yahooInjury(status: unknown, note: unknown, today: string): InjuryInfo {
  const s = String(status ?? "").toUpperCase();
  const map: Record<string, InjuryStatus> = {
    "": "healthy",
    INJ: "out",
    O: "out",
    OUT: "out",
    GTD: "questionable",
    DTD: "day-to-day",
    SUSP: "suspended",
    "NA": "unknown",
    "O-SEASON": "out-for-season",
  };
  return { status: map[s] ?? "unknown", note: note ? String(note) : s && !map[s] ? s : undefined, updatedAt: today, source: "yahoo" };
}

export function parsePlayerMeta(playerArr: unknown, today: string): Player {
  const meta = yflat(Array.isArray(playerArr) ? playerArr[0] : playerArr);
  const name = (meta.name as Json)?.full ?? "Unknown";
  const eligible = ((meta.eligible_positions as { position: string }[]) ?? [])
    .map((p) => p.position)
    .filter((p): p is Position => ["PG", "SG", "SF", "PF", "C"].includes(p));
  const display = String(meta.display_position ?? "")
    .split(",")
    .filter((p): p is Position => ["PG", "SG", "SF", "PF", "C"].includes(p));
  const key = String(meta.player_key);
  return {
    id: `y-${key}`,
    name: String(name),
    nbaTeam: normalizeTeamAbbr(String(meta.editorial_team_abbr ?? "FA")),
    positions: eligible.length ? eligible : display.length ? display : ["SF"],
    injury: yahooInjury(meta.status, meta.injury_note, today),
    stats: {},
    externalIds: { yahoo: key },
    percentOwned: (meta.percent_owned as Json)?.value !== undefined ? Number((meta.percent_owned as Json).value) : undefined,
  };
}

/** Raw stat totals from a Yahoo stats array. */
export function parseStatValues(stats: { stat: Json }[]): Partial<Record<StatKey | "gp" | "min", number>> {
  const out: Partial<Record<StatKey | "gp" | "min", number>> = {};
  for (const { stat } of stats ?? []) {
    const id = String(stat.stat_id);
    const raw = String(stat.value ?? "");
    if (YAHOO_COMPOSITE[id]) {
      const m = raw.match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
      if (m) {
        const [mk, ak] = YAHOO_COMPOSITE[id];
        out[mk] = Number(m[1]);
        out[ak] = Number(m[2]);
      }
      continue;
    }
    const key = YAHOO_STAT_KEYS[id];
    if (!key) continue;
    const n = Number(raw);
    if (raw !== "" && raw !== "-" && Number.isFinite(n)) out[key] = n;
  }
  return out;
}

/**
 * Yahoo returns stat totals for a coverage period. Convert to per-game
 * averages using games played; returns undefined if GP isn't available
 * (we never guess a denominator).
 */
export function totalsToLine(t: Partial<Record<StatKey | "gp" | "min", number>>): StatLine | undefined {
  const gp = t.gp;
  if (!gp || gp <= 0) return undefined;
  const per = (k: StatKey | "min") => Math.round(((t[k] ?? 0) / gp) * 100) / 100;
  const line: StatLine = {
    gp,
    min: per("min"),
    pts: per("pts"),
    reb: t.reb !== undefined ? per("reb") : Math.round((((t.oreb ?? 0) + (t.dreb ?? 0)) / gp) * 100) / 100,
    ast: per("ast"),
    stl: per("stl"),
    blk: per("blk"),
    tov: per("tov"),
    tpm: per("tpm"),
    fgm: per("fgm"),
    fga: per("fga"),
    ftm: per("ftm"),
    fta: per("fta"),
  };
  if (t.oreb !== undefined) line.oreb = per("oreb");
  if (t.dreb !== undefined) line.dreb = per("dreb");
  if (t.tpa !== undefined) line.tpa = per("tpa");
  return line;
}

export interface ParsedTeam {
  team: FantasyTeam;
  players: Player[];
  isOwnedByCurrentLogin: boolean;
}

export function parseTeamMeta(teamArr: unknown) {
  const meta = yflat(Array.isArray(teamArr) ? teamArr[0] : teamArr);
  const managers = (meta.managers as { manager: Json }[]) ?? [];
  const manager = managers[0]?.manager;
  return {
    key: String(meta.team_key),
    name: String(meta.name ?? "Team"),
    manager: manager?.nickname ? String(manager.nickname) : undefined,
    isMine: String(meta.is_owned_by_current_login ?? "0") === "1" || managers.some((m) => String(m.manager?.is_current_login ?? "0") === "1"),
  };
}

export function parseTeamsWithRosters(json: Json, today: string): ParsedTeam[] {
  const league = (json.fantasy_content as Json).league as unknown[];
  const teams = ycoll<unknown[]>((league[1] as Json).teams, "team");
  return teams.map((teamArr) => {
    const m = parseTeamMeta(teamArr);
    const rest = yflat(teamArr.slice(1));
    const roster = rest.roster as Json | undefined;
    const playersColl = (roster?.["0"] as Json | undefined)?.players;
    const players = ycoll<unknown[]>(playersColl, "player").map((p) => parsePlayerMeta(p, today));
    return {
      team: { id: `y-${m.key}`, name: m.name, manager: m.manager, isMine: m.isMine, playerIds: players.map((p) => p.id), externalIds: { yahoo: m.key } },
      players,
      isOwnedByCurrentLogin: m.isMine,
    };
  });
}

export function parseStandings(json: Json): StandingRow[] {
  const league = (json.fantasy_content as Json).league as unknown[];
  const standings = ((league[1] as Json).standings as unknown[])?.[0] as Json;
  const teams = ycoll<unknown[]>(standings?.teams, "team");
  return teams.map((teamArr) => {
    const m = parseTeamMeta(teamArr);
    const rest = yflat(teamArr.slice(1));
    const ts = rest.team_standings as Json | undefined;
    const ot = (ts?.outcome_totals as Json) ?? {};
    return {
      teamId: `y-${m.key}`,
      wins: Number(ot.wins ?? 0),
      losses: Number(ot.losses ?? 0),
      ties: Number(ot.ties ?? 0),
      rank: ts?.rank !== undefined && ts.rank !== "" ? Number(ts.rank) : undefined,
      gamesBack: ts?.games_back !== undefined && ts.games_back !== "-" ? Number(ts.games_back) : undefined,
    };
  });
}

/** Find the matchup involving `myTeamKey` in a scoreboard response. */
export function parseMyMatchup(json: Json, myTeamKey: string): Matchup | undefined {
  const league = (json.fantasy_content as Json).league as unknown[];
  const scoreboard = (league[1] as Json).scoreboard as Json;
  const list = ycoll<Json>((scoreboard?.["0"] as Json | undefined)?.matchups, "matchup");
  for (const mu of list) {
    const teams = ycoll<unknown[]>((mu["0"] as Json)?.teams, "team");
    const sides = teams.map((teamArr) => {
      const m = parseTeamMeta(teamArr);
      const rest = yflat(teamArr.slice(1));
      const stats = ((rest.team_stats as Json)?.stats as { stat: Json }[]) ?? [];
      const remaining = ((rest.team_remaining_games as Json)?.total as Json) ?? {};
      const totals = parseStatValues(stats);
      delete totals.gp;
      delete totals.min;
      return {
        key: m.key,
        side: {
          teamId: `y-${m.key}`,
          totals: totals as Partial<Record<StatKey, number>>,
          gamesPlayed: Number(remaining.completed_games ?? 0),
        },
      };
    });
    const mine = sides.find((s) => s.key === myTeamKey);
    const opp = sides.find((s) => s.key !== myTeamKey);
    if (mine && opp) {
      return {
        week: Number(mu.week ?? 0),
        weekStart: String(mu.week_start ?? ""),
        weekEnd: String(mu.week_end ?? ""),
        me: mine.side,
        opponent: opp.side,
        source: "yahoo",
        updatedAt: new Date().toISOString(),
      };
    }
  }
  return undefined;
}

/** Players collection with stats (league/{key}/players;player_keys=…/stats). */
export function parsePlayersWithStats(json: Json): { key: string; totals: ReturnType<typeof parseStatValues> }[] {
  const league = (json.fantasy_content as Json).league as unknown[];
  const players = ycoll<unknown[]>((league[1] as Json).players, "player");
  return players.map((p) => {
    const meta = yflat(p[0]);
    const rest = yflat(p.slice(1));
    const stats = ((rest.player_stats as Json)?.stats as { stat: Json }[]) ?? [];
    return { key: String(meta.player_key), totals: parseStatValues(stats) };
  });
}

export function parseFreeAgents(json: Json, today: string): Player[] {
  const league = (json.fantasy_content as Json).league as unknown[];
  return ycoll<unknown[]>((league[1] as Json).players, "player").map((p) => parsePlayerMeta(p, today));
}

export interface YahooLeagueSummary {
  key: string;
  name: string;
  season: string;
  numTeams: number;
  scoringType: string;
}

export function parseUserLeagues(json: Json): YahooLeagueSummary[] {
  const users = ycoll<unknown[]>((json.fantasy_content as Json).users, "user");
  const out: YahooLeagueSummary[] = [];
  for (const u of users) {
    const games = ycoll<unknown[]>(yflat(u.slice(1)).games, "game");
    for (const g of games) {
      const leagues = ycoll<unknown[]>(yflat(g.slice(1)).leagues, "league");
      for (const l of leagues) {
        const m = yflat(l);
        out.push({
          key: String(m.league_key),
          name: String(m.name),
          season: String(m.season),
          numTeams: Number(m.num_teams ?? 0),
          scoringType: String(m.scoring_type ?? ""),
        });
      }
    }
  }
  return out;
}
