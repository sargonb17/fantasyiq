/**
 * balldontlie.io NBA API adapter (https://docs.balldontlie.io).
 * Free tier: players, games. ALL-STAR: game player stats, injuries. Key goes in
 * BALLDONTLIE_API_KEY (server only). Mapping functions are pure for testing.
 */
import { normalizeTeamAbbr } from "@/lib/domain/defaults";
import type { GameLogEntry, InjuryInfo, InjuryStatus, NbaGame } from "@/lib/domain/types";

export const BDL_BASE = "https://api.balldontlie.io/v1";

export interface BdlTeam {
  id: number;
  abbreviation: string;
}
export interface BdlPlayer {
  id: number;
  first_name: string;
  last_name: string;
  position?: string;
  team?: BdlTeam | null;
}
export interface BdlGame {
  id: number;
  date: string;
  datetime?: string | null;
  season: number;
  status?: string;
  home_team: BdlTeam;
  visitor_team: BdlTeam;
  home_team_score?: number;
  visitor_team_score?: number;
}
export interface BdlStat {
  id: number;
  min: string | null;
  fgm: number | null;
  fga: number | null;
  ftm: number | null;
  fta: number | null;
  fg3m: number | null;
  fg3a?: number | null;
  oreb?: number | null;
  dreb?: number | null;
  reb: number | null;
  ast: number | null;
  stl: number | null;
  blk: number | null;
  turnover: number | null;
  pts: number | null;
  player: { id: number };
  team: BdlTeam;
  game: { id: number; date: string; home_team_id: number; visitor_team_id: number; home_team_score?: number; visitor_team_score?: number };
}
export interface BdlInjury {
  player: { id: number };
  status: string;
  description?: string;
  return_date?: string;
}

export function parseMinutes(min: string | null | undefined): number {
  if (!min) return 0;
  const [m, s] = String(min).split(":");
  const v = Number(m) + (s ? Number(s) / 60 : 0);
  return Number.isFinite(v) ? Math.round(v * 10) / 10 : 0;
}

/** Map a balldontlie stat row to a game log entry; needs team id → abbr for the opponent. */
export function statToGameLog(s: BdlStat, teamAbbrById: Map<number, string>): GameLogEntry {
  const home = s.game.home_team_id === s.team.id;
  const oppId = home ? s.game.visitor_team_id : s.game.home_team_id;
  const my = home ? s.game.home_team_score : s.game.visitor_team_score;
  const their = home ? s.game.visitor_team_score : s.game.home_team_score;
  return {
    date: s.game.date.slice(0, 10),
    opponent: normalizeTeamAbbr(teamAbbrById.get(oppId) ?? "?"),
    home,
    result: my !== undefined && their !== undefined && (my || their) ? `${my > their ? "W" : "L"} ${my}-${their}` : undefined,
    min: parseMinutes(s.min),
    pts: s.pts ?? 0,
    reb: s.reb ?? 0,
    ast: s.ast ?? 0,
    stl: s.stl ?? 0,
    blk: s.blk ?? 0,
    tov: s.turnover ?? 0,
    tpm: s.fg3m ?? 0,
    fgm: s.fgm ?? 0,
    fga: s.fga ?? 0,
    ftm: s.ftm ?? 0,
    fta: s.fta ?? 0,
  };
}

export function gameToNbaGame(g: BdlGame): NbaGame {
  return {
    id: `bdl-${g.id}`,
    date: g.date.slice(0, 10),
    time: g.datetime ?? undefined,
    home: normalizeTeamAbbr(g.home_team.abbreviation),
    away: normalizeTeamAbbr(g.visitor_team.abbreviation),
    status: g.status,
    source: "balldontlie",
  };
}

export function mapInjury(i: BdlInjury, today: string): InjuryInfo {
  const s = i.status.toLowerCase();
  const status: InjuryStatus = s.includes("day") ? "day-to-day" : s.includes("question") ? "questionable" : s.includes("doubt") ? "doubtful" : s.includes("season") ? "out-for-season" : s.includes("out") ? "out" : "unknown";
  const note = [i.description, i.return_date ? `return: ${i.return_date}` : ""].filter(Boolean).join(" · ");
  return { status, note: note || undefined, updatedAt: today, source: "balldontlie" };
}

/** balldontlie seasons are labeled by start year. */
export function seasonStartYear(today: string): number {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  return m >= 9 ? y : y - 1;
}
