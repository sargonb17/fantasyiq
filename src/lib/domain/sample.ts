/**
 * SAMPLE DATA GENERATOR — every name and number produced here is fictional.
 * It exists so the app can be explored before real data is connected. All
 * generated records are tagged with source "sample" and the UI labels them.
 */
import { windowsFromGameLog } from "@/lib/analytics/stats";
import { addDays, isoDate, weekBounds } from "@/lib/analytics/schedule";
import { DEFAULT_SETTINGS, NBA_TEAMS } from "./defaults";
import type {
  FantasyTeam,
  GameLogEntry,
  LeagueSettings,
  Matchup,
  NbaGame,
  Player,
  Position,
  StandingRow,
  StatKey,
} from "./types";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ["Marcus", "Dante", "Elijah", "Tobias", "Quentin", "Jalen", "Rafael", "Desmond", "Kofi", "Isaiah", "Malik", "Andre", "Theo", "Caleb", "Darius", "Lucas", "Mateo", "Nikolai", "Omar", "Xavier", "Jonah", "Felix", "Grant", "Hugo", "Ivan", "Kendall", "Lionel", "Moses", "Nate", "Orion", "Pierce", "Reggie", "Silas", "Terrell", "Vince", "Wes", "Zion", "Brice", "Cedric", "Emmett"];
const LAST = ["Vale", "Okafor", "Brennan", "Castillo", "Draper", "Ellison", "Fontaine", "Garrity", "Holloway", "Iverson", "Jansen", "Kowalski", "Lindqvist", "Mbeki", "Navarro", "Oduya", "Pryce", "Quarles", "Ridley", "Sorensen", "Thibault", "Underwood", "Vasquez", "Whitfield", "Yancey", "Zeller", "Ashby", "Bramwell", "Cormier", "Delacroix", "Easterly", "Fairbanks", "Galloway", "Hargrove", "Ingram-Cole", "Jaworski", "Kincaid", "Lockhart", "Mercer", "Northcutt"];

type Archetype = { pos: Position[]; min: number; pts: number; reb: number; ast: number; stl: number; blk: number; tov: number; tpm: number; fga: number; fgp: number; fta: number; ftp: number };
const ARCHETYPES: Archetype[] = [
  { pos: ["PG"], min: 33, pts: 21, reb: 4.5, ast: 8, stl: 1.4, blk: 0.3, tov: 3.2, tpm: 2.6, fga: 17, fgp: 0.46, fta: 5.5, ftp: 0.87 },
  { pos: ["PG", "SG"], min: 29, pts: 15, reb: 3.5, ast: 5, stl: 1.2, blk: 0.3, tov: 2.1, tpm: 2.3, fga: 13, fgp: 0.44, fta: 3, ftp: 0.84 },
  { pos: ["SG", "SF"], min: 31, pts: 19, reb: 4.5, ast: 3, stl: 1.1, blk: 0.4, tov: 1.9, tpm: 2.8, fga: 15, fgp: 0.45, fta: 4, ftp: 0.85 },
  { pos: ["SF", "PF"], min: 32, pts: 17, reb: 7, ast: 3.5, stl: 1.3, blk: 0.8, tov: 1.8, tpm: 1.8, fga: 13.5, fgp: 0.48, fta: 3.8, ftp: 0.78 },
  { pos: ["PF", "C"], min: 30, pts: 15, reb: 9.5, ast: 2.3, stl: 0.8, blk: 1.4, tov: 1.7, tpm: 0.9, fga: 11, fgp: 0.53, fta: 4, ftp: 0.72 },
  { pos: ["C"], min: 29, pts: 13, reb: 11, ast: 2, stl: 0.7, blk: 1.9, tov: 1.6, tpm: 0.2, fga: 9, fgp: 0.6, fta: 4, ftp: 0.66 },
  { pos: ["SG"], min: 25, pts: 11, reb: 3, ast: 2.2, stl: 0.9, blk: 0.2, tov: 1.1, tpm: 2.2, fga: 9, fgp: 0.43, fta: 1.8, ftp: 0.86 },
  { pos: ["SF"], min: 26, pts: 10, reb: 4.5, ast: 1.8, stl: 1.2, blk: 0.6, tov: 1, tpm: 1.5, fga: 8, fgp: 0.46, fta: 1.6, ftp: 0.79 },
];

function vary(r: () => number, base: number, spread: number) {
  return Math.max(0, base * (1 + (r() * 2 - 1) * spread));
}

function poisson(r: () => number, mean: number) {
  if (mean <= 0) return 0;
  const L = Math.exp(-mean);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= r();
  } while (p > L && k < 80);
  return k - 1;
}

const TEAMS = Object.keys(NBA_TEAMS);

export function generateSchedule(seasonStart: string, seasonEnd: string, seed = 7): NbaGame[] {
  const r = rng(seed);
  const games: NbaGame[] = [];
  const lastPlayed: Record<string, string> = {};
  for (let d = seasonStart; d <= seasonEnd; d = addDays(d, 1)) {
    const n = 4 + Math.floor(r() * 8);
    const pool = TEAMS.filter((t) => lastPlayed[t] !== addDays(d, -1) || r() < 0.25).sort(() => r() - 0.5);
    for (let i = 0; i + 1 < pool.length && i / 2 < n; i += 2) {
      games.push({ id: `s-${d}-${pool[i]}`, date: d, home: pool[i], away: pool[i + 1], source: "sample" });
      lastPlayed[pool[i]] = d;
      lastPlayed[pool[i + 1]] = d;
    }
  }
  return games;
}

export interface SampleLeague {
  settings: LeagueSettings;
  players: Record<string, Player>;
  teams: FantasyTeam[];
  standings: StandingRow[];
  matchup: Matchup;
  schedule: NbaGame[];
}

export function generateSampleLeague(today = isoDate(new Date()), seed = 42): SampleLeague {
  const r = rng(seed);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const startYear = month >= 9 ? year : year - 1;
  const seasonStart = `${startYear}-10-21`;
  const seasonEnd = `${startYear + 1}-04-12`;
  const schedule = generateSchedule(seasonStart, seasonEnd, seed + 1);

  const names = new Set<string>();
  const players: Record<string, Player> = {};
  const count = 8 * 13 + 56;
  for (let i = 0; i < count; i++) {
    let name = "";
    do name = `${FIRST[Math.floor(r() * FIRST.length)]} ${LAST[Math.floor(r() * LAST.length)]}`;
    while (names.has(name));
    names.add(name);
    const arch = ARCHETYPES[Math.floor(r() * ARCHETYPES.length)];
    // Tiered quality: earlier players are better (they'll be drafted).
    const tier = i < 30 ? 1.25 : i < 70 ? 1.05 : i < 104 ? 0.9 : 0.72;
    const q = tier * vary(r, 1, 0.12);
    const nbaTeam = TEAMS[Math.floor(r() * TEAMS.length)];
    const means = {
      min: Math.min(38, arch.min * (0.85 + 0.15 * q)),
      pts: arch.pts * q,
      reb: arch.reb * vary(r, q, 0.15),
      ast: arch.ast * vary(r, q, 0.15),
      stl: arch.stl * vary(r, q, 0.2),
      blk: arch.blk * vary(r, q, 0.25),
      tov: arch.tov * vary(r, q, 0.15),
      tpm: arch.tpm * vary(r, q, 0.2),
      fga: arch.fga * q,
      fgp: Math.min(0.68, arch.fgp + (r() - 0.5) * 0.05),
      fta: arch.fta * vary(r, q, 0.2),
      ftp: Math.min(0.93, arch.ftp + (r() - 0.5) * 0.08),
    };
    const durability = 0.75 + r() * 0.25;
    // A few players with a recent role change (minutes trending up) for waiver interest.
    const breakout = i >= 104 && r() < 0.2;
    const log: GameLogEntry[] = [];
    for (const g of schedule) {
      if (g.date >= today) break;
      if (g.home !== nbaTeam && g.away !== nbaTeam) continue;
      if (r() > durability) continue;
      const recent = breakout && Date.parse(today) - Date.parse(g.date) < 16 * 86_400_000;
      const boost = recent ? 1.45 : 1;
      const minutes = Math.round(vary(r, means.min * boost, 0.18));
      const scale = (minutes / means.min) * 1;
      const fga = poisson(r, means.fga * scale);
      const fgm = Math.min(fga, Math.round(fga * vary(r, means.fgp, 0.18)));
      const fta = poisson(r, means.fta * scale);
      const ftm = Math.min(fta, Math.round(fta * vary(r, means.ftp, 0.12)));
      const tpm = Math.min(fgm, poisson(r, means.tpm * scale));
      const pts = 2 * (fgm - tpm) + 3 * tpm + ftm;
      const home = g.home === nbaTeam;
      log.push({
        date: g.date,
        opponent: home ? g.away : g.home,
        home,
        min: minutes,
        pts,
        reb: poisson(r, means.reb * scale),
        ast: poisson(r, means.ast * scale),
        stl: poisson(r, means.stl * scale),
        blk: poisson(r, means.blk * scale),
        tov: poisson(r, means.tov * scale),
        tpm,
        fgm,
        fga,
        ftm,
        fta,
      });
    }
    const roll = r();
    const injury =
      roll < 0.04
        ? { status: "out" as const, note: "Sample injury (fictional)", source: "sample" as const }
        : roll < 0.08
          ? { status: "day-to-day" as const, note: "Sample injury (fictional)", source: "sample" as const }
          : roll < 0.1
            ? { status: "questionable" as const, note: "Sample injury (fictional)", source: "sample" as const }
            : { status: "healthy" as const, source: "sample" as const };
    const id = `sample-${i}`;
    players[id] = {
      id,
      name,
      nbaTeam,
      positions: arch.pos,
      injury,
      gameLog: log.reverse(),
      stats: windowsFromGameLog(log, addDays(today, -1)),
      statsSource: "sample",
      statsUpdatedAt: today,
    };
  }

  // Snake draft by a noisy value so teams differ.
  const ids = Object.keys(players).slice(0, 104);
  const teamNames = ["My Team", "Glass Cleaners", "Pick & Pop", "Triple Threat", "Fast Break", "Bench Mob", "Corner Three", "And-One"];
  const teams: FantasyTeam[] = teamNames.map((name, i) => ({
    id: `team-${i}`,
    name,
    manager: i === 0 ? "You" : `Manager ${i + 1}`,
    playerIds: [],
    isMine: i === 0,
  }));
  const order = ids.sort(() => r() - 0.5).sort((a, b) => Number(a.split("-")[1]) - Number(b.split("-")[1]) + (r() - 0.5) * 40);
  order.forEach((id, k) => {
    const round = Math.floor(k / 8);
    const pick = k % 8;
    const t = round % 2 === 0 ? pick : 7 - pick;
    teams[t].playerIds.push(id);
  });

  const standings: StandingRow[] = teams.map((t) => {
    const w = Math.floor(r() * 40) + 20;
    const l = Math.floor(r() * 40) + 20;
    return { teamId: t.id, wins: w, losses: l, ties: Math.floor(r() * 6) };
  });
  standings.sort((a, b) => b.wins - b.losses - (a.wins - a.losses)).forEach((s, i) => (s.rank = i + 1));

  const { start, end } = weekBounds(today);
  const totalsFor = (team: FantasyTeam) => {
    const t: Partial<Record<StatKey, number>> = {};
    let gp = 0;
    for (const id of team.playerIds) {
      for (const g of players[id].gameLog ?? []) {
        if (g.date >= start && g.date < today) {
          gp++;
          for (const k of ["pts", "reb", "ast", "stl", "blk", "tov", "tpm", "fgm", "fga", "ftm", "fta"] as const)
            t[k] = (t[k] ?? 0) + g[k];
        }
      }
    }
    return { totals: t, gamesPlayed: gp };
  };
  const matchup: Matchup = {
    week: Math.max(1, Math.ceil((Date.parse(start) - Date.parse(seasonStart)) / (7 * 86_400_000)) + 1),
    weekStart: start,
    weekEnd: end,
    me: { teamId: teams[0].id, ...totalsFor(teams[0]) },
    opponent: { teamId: teams[3].id, ...totalsFor(teams[3]) },
    source: "sample",
    updatedAt: new Date().toISOString(),
  };

  return {
    settings: { ...DEFAULT_SETTINGS, name: "Sample League (fictional)", settingsSource: "sample" },
    players,
    teams,
    standings,
    matchup,
    schedule,
  };
}
