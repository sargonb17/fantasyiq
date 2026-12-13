// Core domain model for FantasyIQ.
// Every stat value carries its provenance (`source`) so the UI can separate
// real historical data from projections and from sample/demo data.

export type StatKey =
  | "pts"
  | "reb"
  | "ast"
  | "stl"
  | "blk"
  | "tov"
  | "tpm"
  | "fgm"
  | "fga"
  | "ftm"
  | "fta"
  | "oreb"
  | "dreb"
  | "tpa"
  | "pf";

/** Per-game averages over a window, plus games played and minutes. */
export interface StatLine {
  gp: number;
  min: number;
  pts: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  tov: number;
  tpm: number;
  fgm: number;
  fga: number;
  ftm: number;
  fta: number;
  oreb?: number;
  dreb?: number;
  tpa?: number;
  pf?: number;
}

export type StatWindow = "season" | "l7" | "l14" | "l30";
export const STAT_WINDOWS: StatWindow[] = ["season", "l30", "l14", "l7"];
export const WINDOW_LABEL: Record<StatWindow, string> = {
  season: "Season",
  l30: "Last 30",
  l14: "Last 14",
  l7: "Last 7",
};

export type DataSource = "manual" | "csv" | "yahoo" | "balldontlie" | "sample";

export const SOURCE_LABEL: Record<DataSource, string> = {
  manual: "Manual entry",
  csv: "CSV import",
  yahoo: "Yahoo Fantasy",
  balldontlie: "balldontlie.io",
  sample: "Sample data (fictional)",
};

export interface GameLogEntry {
  date: string; // ISO yyyy-mm-dd
  opponent: string;
  home: boolean;
  result?: string; // e.g. "W 112-104"
  min: number;
  pts: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  tov: number;
  tpm: number;
  fgm: number;
  fga: number;
  ftm: number;
  fta: number;
}

export type InjuryStatus =
  | "healthy"
  | "day-to-day"
  | "questionable"
  | "doubtful"
  | "out"
  | "out-for-season"
  | "suspended"
  | "unknown";

export interface InjuryInfo {
  status: InjuryStatus;
  note?: string;
  updatedAt?: string;
  source?: DataSource;
}

export type Position = "PG" | "SG" | "SF" | "PF" | "C";
export const POSITIONS: Position[] = ["PG", "SG", "SF", "PF", "C"];

export interface Player {
  id: string;
  name: string;
  nbaTeam: string; // abbreviation, e.g. "BOS"
  positions: Position[];
  injury?: InjuryInfo;
  stats: Partial<Record<StatWindow, StatLine>>;
  /** Where the stats came from and when. */
  statsSource?: DataSource;
  statsUpdatedAt?: string;
  gameLog?: GameLogEntry[];
  /** IDs in external systems, for re-syncing. */
  externalIds?: { yahoo?: string; balldontlie?: number };
  /** Usage rate (%) if a provider supplies it. */
  usage?: number;
  /** Percent rostered across Yahoo leagues if available. */
  percentOwned?: number;
  notes?: string;
}

export interface FantasyTeam {
  id: string;
  name: string;
  manager?: string;
  playerIds: string[];
  isMine: boolean;
  externalIds?: { yahoo?: string };
}

export interface StandingRow {
  teamId: string;
  wins: number;
  losses: number;
  ties: number;
  rank?: number;
  gamesBack?: number;
}

/** A league category definition. Percentage categories are derived from makes/attempts. */
export interface CategoryDef {
  id: string; // e.g. "fg_pct"
  label: string; // e.g. "FG%"
  kind: "counting" | "percentage";
  /** For counting categories: the stat to sum. */
  stat?: StatKey;
  /** For percentage categories: makes and attempts stats. */
  makes?: StatKey;
  attempts?: StatKey;
  /** false for turnovers. */
  higherIsBetter: boolean;
}

export type LeagueFormat = "h2h-categories" | "h2h-most-categories" | "roto";

export interface RosterSlot {
  slot: string; // "PG", "G", "UTIL", "BN", "IL"
  count: number;
  eligible: Position[] | "any";
  active: boolean; // counts toward weekly production
}

export interface LeagueSettings {
  name: string;
  platform: "yahoo" | "manual";
  teamCount: number;
  format: LeagueFormat;
  categories: CategoryDef[];
  rosterSlots: RosterSlot[];
  primaryPriorities: string[]; // category ids
  secondaryPriorities: string[];
  tradePhilosophy: "open" | "selective" | "untouchable-core";
  /** Max games per week, if the league has a games cap. */
  weeklyGamesCap?: number;
  season: string; // e.g. "2026-27"
  settingsSource: DataSource;
  yahooLeagueKey?: string;
}

/** Live category totals for one side of a weekly matchup (actual results to date). */
export interface MatchupSide {
  teamId: string;
  /** Raw stat totals accumulated so far this week (makes/attempts for percentages). */
  totals: Partial<Record<StatKey, number>>;
  gamesPlayed: number;
}

export interface Matchup {
  week: number;
  weekStart: string; // ISO date
  weekEnd: string;
  me: MatchupSide;
  opponent: MatchupSide;
  source: DataSource;
  updatedAt: string;
}

export interface NbaGame {
  id: string;
  date: string; // ISO yyyy-mm-dd
  time?: string; // ISO datetime if known
  home: string;
  away: string;
  status?: string;
  source: DataSource;
}

export interface Briefing {
  date: string;
  text: string;
  generatedAt: string;
  model?: string;
}
