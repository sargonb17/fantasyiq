import type { CategoryDef, LeagueSettings, RosterSlot, StatLine } from "./types";

/** Standard Yahoo 9-category set. Users can edit this; Yahoo import overwrites it with the real league settings. */
export const NINE_CAT: CategoryDef[] = [
  { id: "fg_pct", label: "FG%", kind: "percentage", makes: "fgm", attempts: "fga", higherIsBetter: true },
  { id: "ft_pct", label: "FT%", kind: "percentage", makes: "ftm", attempts: "fta", higherIsBetter: true },
  { id: "tpm", label: "3PM", kind: "counting", stat: "tpm", higherIsBetter: true },
  { id: "pts", label: "PTS", kind: "counting", stat: "pts", higherIsBetter: true },
  { id: "reb", label: "REB", kind: "counting", stat: "reb", higherIsBetter: true },
  { id: "ast", label: "AST", kind: "counting", stat: "ast", higherIsBetter: true },
  { id: "stl", label: "STL", kind: "counting", stat: "stl", higherIsBetter: true },
  { id: "blk", label: "BLK", kind: "counting", stat: "blk", higherIsBetter: true },
  { id: "tov", label: "TO", kind: "counting", stat: "tov", higherIsBetter: false },
];

/** Extra categories a league might use instead of / in addition to the standard nine. */
export const OPTIONAL_CATEGORIES: CategoryDef[] = [
  { id: "oreb", label: "OREB", kind: "counting", stat: "oreb", higherIsBetter: true },
  { id: "dreb", label: "DREB", kind: "counting", stat: "dreb", higherIsBetter: true },
  { id: "tpa", label: "3PA", kind: "counting", stat: "tpa", higherIsBetter: true },
  { id: "tp_pct", label: "3P%", kind: "percentage", makes: "tpm", attempts: "tpa", higherIsBetter: true },
  { id: "fgm", label: "FGM", kind: "counting", stat: "fgm", higherIsBetter: true },
  { id: "ftm", label: "FTM", kind: "counting", stat: "ftm", higherIsBetter: true },
];

export const ALL_KNOWN_CATEGORIES: CategoryDef[] = [...NINE_CAT, ...OPTIONAL_CATEGORIES];

export const DEFAULT_ROSTER_SLOTS: RosterSlot[] = [
  { slot: "PG", count: 1, eligible: ["PG"], active: true },
  { slot: "SG", count: 1, eligible: ["SG"], active: true },
  { slot: "G", count: 1, eligible: ["PG", "SG"], active: true },
  { slot: "SF", count: 1, eligible: ["SF"], active: true },
  { slot: "PF", count: 1, eligible: ["PF"], active: true },
  { slot: "F", count: 1, eligible: ["SF", "PF"], active: true },
  { slot: "C", count: 2, eligible: ["C"], active: true },
  { slot: "UTIL", count: 2, eligible: "any", active: true },
  { slot: "BN", count: 3, eligible: "any", active: false },
  { slot: "IL", count: 2, eligible: "any", active: false },
];

export function currentSeasonLabel(now = new Date()): string {
  // NBA season starts in October.
  const y = now.getUTCFullYear();
  const start = now.getUTCMonth() >= 8 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export const DEFAULT_SETTINGS: LeagueSettings = {
  name: "My League",
  platform: "manual",
  teamCount: 8,
  format: "h2h-categories",
  categories: NINE_CAT,
  rosterSlots: DEFAULT_ROSTER_SLOTS,
  primaryPriorities: ["pts", "reb"],
  secondaryPriorities: ["ast", "stl"],
  tradePhilosophy: "open",
  season: currentSeasonLabel(),
  settingsSource: "manual",
};

export const EMPTY_LINE: StatLine = {
  gp: 0,
  min: 0,
  pts: 0,
  reb: 0,
  ast: 0,
  stl: 0,
  blk: 0,
  tov: 0,
  tpm: 0,
  fgm: 0,
  fga: 0,
  ftm: 0,
  fta: 0,
};

export const NBA_TEAMS: Record<string, string> = {
  ATL: "Atlanta Hawks",
  BOS: "Boston Celtics",
  BKN: "Brooklyn Nets",
  CHA: "Charlotte Hornets",
  CHI: "Chicago Bulls",
  CLE: "Cleveland Cavaliers",
  DAL: "Dallas Mavericks",
  DEN: "Denver Nuggets",
  DET: "Detroit Pistons",
  GSW: "Golden State Warriors",
  HOU: "Houston Rockets",
  IND: "Indiana Pacers",
  LAC: "LA Clippers",
  LAL: "Los Angeles Lakers",
  MEM: "Memphis Grizzlies",
  MIA: "Miami Heat",
  MIL: "Milwaukee Bucks",
  MIN: "Minnesota Timberwolves",
  NOP: "New Orleans Pelicans",
  NYK: "New York Knicks",
  OKC: "Oklahoma City Thunder",
  ORL: "Orlando Magic",
  PHI: "Philadelphia 76ers",
  PHX: "Phoenix Suns",
  POR: "Portland Trail Blazers",
  SAC: "Sacramento Kings",
  SAS: "San Antonio Spurs",
  TOR: "Toronto Raptors",
  UTA: "Utah Jazz",
  WAS: "Washington Wizards",
};

/** Normalize common alternate abbreviations to the canonical ones above. */
export function normalizeTeamAbbr(raw: string): string {
  const t = raw.trim().toUpperCase();
  const map: Record<string, string> = {
    BRK: "BKN",
    BKO: "BKN",
    GS: "GSW",
    NO: "NOP",
    NOR: "NOP",
    NY: "NYK",
    PHO: "PHX",
    SA: "SAS",
    UTAH: "UTA",
    UTH: "UTA",
    WSH: "WAS",
    CHO: "CHA",
    LA: "LAC",
  };
  return map[t] ?? t;
}
