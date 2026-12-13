import Papa from "papaparse";
import { windowsFromGameLog } from "@/lib/analytics/stats";
import { normalizeTeamAbbr } from "@/lib/domain/defaults";
import type {
  GameLogEntry,
  InjuryStatus,
  NbaGame,
  Player,
  Position,
  StatLine,
  StatWindow,
} from "@/lib/domain/types";
import { POSITIONS } from "@/lib/domain/types";

export interface ImportIssue {
  row: number;
  message: string;
}

export interface PlayerImportRow {
  player: Player;
  /** Fantasy team name from the CSV, `null` for explicit free agent, undefined if column absent. */
  fantasyTeam?: string | null;
}

export interface PlayerImportResult {
  rows: PlayerImportRow[];
  issues: ImportIssue[];
  detectedWindows: StatWindow[];
}

export function slugId(name: string, team: string) {
  return (
    "p-" +
    `${name}-${team}`
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
  );
}

export function normalizeName(name: string) {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, "")
    .replace(/[^a-z]/g, "");
}

/** Map a raw header to a canonical key, e.g. "3PTM" -> "tpm", "FG%" -> "fg_pct". */
const ALIASES: Record<string, string> = {
  player: "name",
  playername: "name",
  name: "name",
  fullname: "name",
  team: "team",
  nbateam: "team",
  tm: "team",
  pos: "positions",
  position: "positions",
  positions: "positions",
  eligiblepositions: "positions",
  owner: "fantasy_team",
  fantasyteam: "fantasy_team",
  rosteredby: "fantasy_team",
  manager: "fantasy_team",
  status: "injury_status",
  injury: "injury_status",
  injurystatus: "injury_status",
  injurynote: "injury_note",
  note: "injury_note",
  notes: "injury_note",
  gp: "gp",
  g: "gp",
  games: "gp",
  gamesplayed: "gp",
  min: "min",
  mpg: "min",
  minutes: "min",
  pts: "pts",
  points: "pts",
  ppg: "pts",
  reb: "reb",
  rebounds: "reb",
  trb: "reb",
  rpg: "reb",
  ast: "ast",
  assists: "ast",
  apg: "ast",
  stl: "stl",
  steals: "stl",
  spg: "stl",
  blk: "blk",
  blocks: "blk",
  bpg: "blk",
  to: "tov",
  tov: "tov",
  turnovers: "tov",
  "3pm": "tpm",
  "3ptm": "tpm",
  "3p": "tpm",
  fg3m: "tpm",
  tpm: "tpm",
  threes: "tpm",
  "3pa": "tpa",
  fg3a: "tpa",
  fgm: "fgm",
  fga: "fga",
  ftm: "ftm",
  fta: "fta",
  "fg%": "fg_pct",
  fgpct: "fg_pct",
  fg_pct: "fg_pct",
  "ft%": "ft_pct",
  ftpct: "ft_pct",
  ft_pct: "ft_pct",
  oreb: "oreb",
  dreb: "dreb",
  usg: "usage",
  "usg%": "usage",
  usage: "usage",
  date: "date",
  gamedate: "date",
  opp: "opponent",
  opponent: "opponent",
  vs: "opponent",
  home: "home",
  away: "away",
  visitor: "away",
  result: "result",
  "%owned": "percent_owned",
  owned: "percent_owned",
  rostered: "percent_owned",
};

const WINDOW_PREFIX: Record<string, StatWindow> = {
  season: "season",
  szn: "season",
  l7: "l7",
  last7: "l7",
  l14: "l14",
  last14: "l14",
  l30: "l30",
  last30: "l30",
};

export function canonicalHeader(raw: string): { key: string; window?: StatWindow } {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, "");
  // Window prefixes like "L14_PTS", "l14 pts", "last14-reb"
  const m = cleaned.match(/^(season|szn|l7|last7|l14|last14|l30|last30)[_\-.:]?(.+)$/);
  if (m) {
    const inner = canonicalHeader(m[2]);
    return { key: inner.key, window: WINDOW_PREFIX[m[1]] };
  }
  const k = cleaned.replace(/[_\-.]/g, "");
  return { key: ALIASES[cleaned] ?? ALIASES[k] ?? cleaned };
}

function num(v: unknown): number | undefined {
  if (v === null || v === undefined) return undefined;
  const s = String(v).trim().replace(/%$/, "");
  if (s === "" || s === "-" || s === "—") return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

export function parsePositions(raw: string | undefined): Position[] {
  if (!raw) return [];
  const parts = raw
    .toUpperCase()
    .split(/[\s,/|;-]+/)
    .filter(Boolean);
  const out = new Set<Position>();
  for (const p of parts) {
    if ((POSITIONS as string[]).includes(p)) out.add(p as Position);
    else if (p === "G") {
      out.add("PG");
      out.add("SG");
    } else if (p === "F") {
      out.add("SF");
      out.add("PF");
    }
  }
  return [...out];
}

export function parseInjury(raw: string | undefined): InjuryStatus | undefined {
  if (raw === undefined) return undefined;
  const s = raw.trim().toLowerCase();
  if (!s || s === "healthy" || s === "active" || s === "ok") return "healthy";
  if (s === "dtd" || s.includes("day")) return "day-to-day";
  if (s === "gtd" || s.startsWith("q")) return "questionable";
  if (s.startsWith("doubt")) return "doubtful";
  if (s.includes("season") || s === "ofs") return "out-for-season";
  if (s === "o" || s.startsWith("out") || s === "inj" || s === "il" || s === "ir") return "out";
  if (s.startsWith("susp")) return "suspended";
  return "unknown";
}

function lineFrom(values: Record<string, number | undefined>): StatLine | undefined {
  const has = ["pts", "reb", "ast", "stl", "blk", "tpm", "min"].some((k) => values[k] !== undefined);
  if (!has) return undefined;
  const v = (k: string) => values[k] ?? 0;
  let fgm = values.fgm;
  let ftm = values.ftm;
  const fga = values.fga ?? 0;
  const fta = values.fta ?? 0;
  // Derive makes from percentages if only % and attempts are given.
  const pct = (x: number | undefined) => (x === undefined ? undefined : x > 1 ? x / 100 : x);
  if (fgm === undefined && values.fg_pct !== undefined) fgm = +(fga * pct(values.fg_pct)!).toFixed(2);
  if (ftm === undefined && values.ft_pct !== undefined) ftm = +(fta * pct(values.ft_pct)!).toFixed(2);
  const line: StatLine = {
    gp: v("gp"),
    min: v("min"),
    pts: v("pts"),
    reb: v("reb") || (values.oreb ?? 0) + (values.dreb ?? 0),
    ast: v("ast"),
    stl: v("stl"),
    blk: v("blk"),
    tov: v("tov"),
    tpm: v("tpm"),
    fgm: fgm ?? 0,
    fga,
    ftm: ftm ?? 0,
    fta,
  };
  if (values.oreb !== undefined) line.oreb = values.oreb;
  if (values.dreb !== undefined) line.dreb = values.dreb;
  if (values.tpa !== undefined) line.tpa = values.tpa;
  return line;
}

function parse(text: string) {
  return Papa.parse<Record<string, string>>(text.trim(), { header: true, skipEmptyLines: "greedy" });
}

/**
 * Parse a roster / player-stats CSV. Un-prefixed stat columns are season
 * averages; columns prefixed with L7_, L14_, L30_ fill recent windows.
 */
export function parsePlayersCsv(text: string, today: string): PlayerImportResult {
  const res = parse(text);
  const issues: ImportIssue[] = res.errors.slice(0, 10).map((e) => ({ row: (e.row ?? 0) + 2, message: e.message }));
  const headers = (res.meta.fields ?? []).map((h) => ({ raw: h, ...canonicalHeader(h) }));
  if (!headers.some((h) => h.key === "name")) {
    return { rows: [], issues: [{ row: 1, message: 'Missing a "Name" or "Player" column.' }], detectedWindows: [] };
  }
  const detected = new Set<StatWindow>();
  const rows: PlayerImportRow[] = [];

  res.data.forEach((r, i) => {
    const get = (key: string) => {
      const h = headers.find((x) => x.key === key && !x.window);
      return h ? r[h.raw]?.trim() : undefined;
    };
    const name = get("name");
    if (!name) {
      issues.push({ row: i + 2, message: "Row has no player name; skipped." });
      return;
    }
    const team = normalizeTeamAbbr(get("team") ?? "");
    const byWindow: Record<StatWindow, Record<string, number | undefined>> = { season: {}, l7: {}, l14: {}, l30: {} };
    for (const h of headers) {
      const n = num(r[h.raw]);
      if (n === undefined) continue;
      byWindow[h.window ?? "season"][h.key] = n;
    }
    const stats: Partial<Record<StatWindow, StatLine>> = {};
    for (const w of ["season", "l30", "l14", "l7"] as StatWindow[]) {
      const line = lineFrom(byWindow[w]);
      if (line) {
        stats[w] = line;
        detected.add(w);
      }
    }
    const positions = parsePositions(get("positions"));
    if (positions.length === 0) issues.push({ row: i + 2, message: `${name}: no recognised position (PG/SG/SF/PF/C).` });
    if (!team) issues.push({ row: i + 2, message: `${name}: no NBA team given.` });
    const injStatus = parseInjury(get("injury_status"));
    const player: Player = {
      id: slugId(name, team || "fa"),
      name,
      nbaTeam: team || "FA",
      positions: positions.length ? positions : ["SF"],
      stats,
      statsSource: "csv",
      statsUpdatedAt: today,
      ...(injStatus ? { injury: { status: injStatus, note: get("injury_note") || undefined, updatedAt: today, source: "csv" as const } } : {}),
      ...(num(get("usage")) !== undefined ? { usage: num(get("usage")) } : {}),
      ...(num(get("percent_owned")) !== undefined ? { percentOwned: num(get("percent_owned")) } : {}),
    };
    const ftRaw = headers.some((h) => h.key === "fantasy_team") ? get("fantasy_team") ?? "" : undefined;
    const fantasyTeam =
      ftRaw === undefined ? undefined : !ftRaw || /^(fa|free ?agent|waivers?|w|none|-)$/i.test(ftRaw) ? null : ftRaw;
    rows.push({ player, fantasyTeam });
  });
  return { rows, issues, detectedWindows: [...detected] };
}

export interface GameLogImportResult {
  byPlayer: Map<string, { name: string; team?: string; games: GameLogEntry[] }>;
  issues: ImportIssue[];
}

/** Parse a game log CSV (one row per player-game). */
export function parseGameLogCsv(text: string): GameLogImportResult {
  const res = parse(text);
  const issues: ImportIssue[] = [];
  const headers = (res.meta.fields ?? []).map((h) => ({ raw: h, ...canonicalHeader(h) }));
  const byPlayer: GameLogImportResult["byPlayer"] = new Map();
  if (!headers.some((h) => h.key === "name") || !headers.some((h) => h.key === "date")) {
    return { byPlayer, issues: [{ row: 1, message: 'Game logs need "Player" and "Date" columns.' }] };
  }
  res.data.forEach((r, i) => {
    const get = (key: string) => {
      const h = headers.find((x) => x.key === key);
      return h ? r[h.raw]?.trim() : undefined;
    };
    const name = get("name");
    const date = toIsoDate(get("date"));
    if (!name || !date) {
      issues.push({ row: i + 2, message: "Missing player or valid date; skipped." });
      return;
    }
    const n = (k: string) => num(get(k)) ?? 0;
    let opp = get("opponent") ?? "";
    let home = true;
    if (/^@/.test(opp)) {
      home = false;
      opp = opp.slice(1);
    } else if (/^vs\.?\s*/i.test(opp)) opp = opp.replace(/^vs\.?\s*/i, "");
    const fga = n("fga");
    const fta = n("fta");
    const pct = (x: number | undefined) => (x === undefined ? undefined : x > 1 ? x / 100 : x);
    const fgm = num(get("fgm")) ?? Math.round(fga * (pct(num(get("fg_pct"))) ?? 0));
    const ftm = num(get("ftm")) ?? Math.round(fta * (pct(num(get("ft_pct"))) ?? 0));
    const entry: GameLogEntry = {
      date,
      opponent: normalizeTeamAbbr(opp.trim()),
      home,
      result: get("result"),
      min: n("min"),
      pts: n("pts"),
      reb: n("reb"),
      ast: n("ast"),
      stl: n("stl"),
      blk: n("blk"),
      tov: n("tov"),
      tpm: n("tpm"),
      fgm,
      fga,
      ftm,
      fta,
    };
    const key = normalizeName(name);
    const rec = byPlayer.get(key) ?? { name, team: get("team") ? normalizeTeamAbbr(get("team")!) : undefined, games: [] };
    rec.games.push(entry);
    byPlayer.set(key, rec);
  });
  for (const rec of byPlayer.values()) rec.games.sort((a, b) => b.date.localeCompare(a.date));
  return { byPlayer, issues };
}

/** Parse a schedule CSV: Date, Away/Visitor, Home. */
export function parseScheduleCsv(text: string): { games: NbaGame[]; issues: ImportIssue[] } {
  const res = parse(text);
  const issues: ImportIssue[] = [];
  const headers = (res.meta.fields ?? []).map((h) => ({ raw: h, ...canonicalHeader(h) }));
  const games: NbaGame[] = [];
  res.data.forEach((r, i) => {
    const get = (key: string) => {
      const h = headers.find((x) => x.key === key);
      return h ? r[h.raw]?.trim() : undefined;
    };
    const date = toIsoDate(get("date"));
    const home = get("home");
    const away = get("away");
    if (!date || !home || !away) {
      issues.push({ row: i + 2, message: "Needs Date, Away and Home columns; skipped." });
      return;
    }
    const h = normalizeTeamAbbr(home);
    const a = normalizeTeamAbbr(away);
    games.push({ id: `csv-${date}-${a}-${h}`, date, home: h, away: a, source: "csv" });
  });
  return { games, issues };
}

export function toIsoDate(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (us) {
    const y = us[3].length === 2 ? `20${us[3]}` : us[3];
    return `${y}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : undefined;
}

/** Recompute stat windows from a game log (used after a game-log import). */
export function applyGameLog(player: Player, games: GameLogEntry[], asOf: string): Player {
  const byDate = new Map((player.gameLog ?? []).map((g) => [g.date, g]));
  for (const g of games) byDate.set(g.date, g);
  const log = [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
  return { ...player, gameLog: log, stats: { ...player.stats, ...windowsFromGameLog(log, asOf) }, statsSource: "csv", statsUpdatedAt: asOf };
}

export const PLAYER_CSV_TEMPLATE = `Name,Team,Pos,Owner,Status,GP,MIN,FGM,FGA,FTM,FTA,3PM,PTS,REB,AST,STL,BLK,TO,L14_GP,L14_MIN,L14_FGM,L14_FGA,L14_FTM,L14_FTA,L14_3PM,L14_PTS,L14_REB,L14_AST,L14_STL,L14_BLK,L14_TO
Example Player,BOS,PG/SG,My Team,Healthy,20,32.5,8.1,17.2,4.0,4.6,2.7,22.9,4.8,6.1,1.3,0.4,2.6,6,34.0,8.5,17.8,4.3,5.0,3.0,24.3,5.0,6.5,1.5,0.5,2.8
`;

export const GAMELOG_CSV_TEMPLATE = `Player,Team,Date,Opp,MIN,FGM,FGA,FTM,FTA,3PM,PTS,REB,AST,STL,BLK,TO
Example Player,BOS,2026-12-10,@NYK,34,9,18,4,5,3,25,5,7,2,0,3
`;

export const SCHEDULE_CSV_TEMPLATE = `Date,Away,Home
2026-12-15,NYK,BOS
`;
