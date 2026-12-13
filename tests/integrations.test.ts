import { describe, expect, it } from "vitest";
import {
  parseFreeAgents,
  parseLeagueSettings,
  parseMyMatchup,
  parsePlayersWithStats,
  parseStandings,
  parseStatValues,
  parseTeamsWithRosters,
  parseUserLeagues,
  totalsToLine,
  yahooInjury,
  ycoll,
  yflat,
} from "@/lib/integrations/yahoo/parse";
import { gameToNbaGame, mapInjury, parseMinutes, seasonStartYear, statToGameLog, type BdlStat } from "@/lib/integrations/stats/balldontlie";
import { seal, unseal } from "@/lib/integrations/session";

// Fixtures follow the shape of Yahoo Fantasy API v2 `format=json` responses:
// resources are arrays of single-key objects and collections are {"0": …, count}.
const TODAY = "2026-12-13";

const playerArr = (key: string, name: string, team: string, pos: string[], extra: Record<string, unknown>[] = []) => [
  [
    { player_key: key },
    { player_id: key.split(".").pop() },
    { name: { full: name, first: name.split(" ")[0], last: name.split(" ")[1] } },
    { editorial_team_abbr: team },
    { display_position: pos.join(",") },
    { eligible_positions: [...pos.map((p) => ({ position: p })), { position: "Util" }] },
    ...extra,
  ],
];

const teamArr = (key: string, name: string, nickname: string, mine: boolean) => [
  { team_key: key },
  { team_id: key.split(".").pop() },
  { name },
  [],
  mine ? { is_owned_by_current_login: 1 } : [],
  { managers: [{ manager: { manager_id: "1", nickname } }] },
];

describe("Yahoo helpers", () => {
  it("flattens arrays of single-key objects and iterates collections", () => {
    expect(yflat([{ a: 1 }, [{ b: 2 }, []], { c: 3 }])).toEqual({ a: 1, b: 2, c: 3 });
    expect(ycoll({ "0": { team: "x" }, "1": { team: "y" }, count: 2 }, "team")).toEqual(["x", "y"]);
    expect(ycoll(undefined, "team")).toEqual([]);
  });

  it("parses league settings, categories and roster slots", () => {
    const json = {
      fantasy_content: {
        league: [
          { league_key: "466.l.1234", name: "Office League", num_teams: 8, scoring_type: "head", season: "2026", current_week: 8 },
          {
            settings: [
              {
                scoring_type: "head",
                stat_categories: {
                  stats: [
                    { stat: { stat_id: 9004003, display_name: "FGM/A", is_only_display_stat: "1" } },
                    { stat: { stat_id: 5, display_name: "FG%", enabled: "1" } },
                    { stat: { stat_id: 8, display_name: "FT%", enabled: "1" } },
                    { stat: { stat_id: 10, display_name: "3PTM", enabled: "1" } },
                    { stat: { stat_id: 12, display_name: "PTS", enabled: "1" } },
                    { stat: { stat_id: 15, display_name: "REB", enabled: "1" } },
                    { stat: { stat_id: 16, display_name: "AST", enabled: "1" } },
                    { stat: { stat_id: 17, display_name: "ST", enabled: "1" } },
                    { stat: { stat_id: 18, display_name: "BLK", enabled: "1" } },
                    { stat: { stat_id: 19, display_name: "TO", enabled: "1" } },
                    { stat: { stat_id: 99, display_name: "DD", enabled: "1" } },
                  ],
                },
                roster_positions: [
                  { roster_position: { position: "PG", count: 1 } },
                  { roster_position: { position: "G", count: 1 } },
                  { roster_position: { position: "Util", count: 2 } },
                  { roster_position: { position: "BN", count: 3 } },
                  { roster_position: { position: "IL", count: 2 } },
                ],
              },
            ],
          },
        ],
      },
    };
    const s = parseLeagueSettings(json);
    expect(s.name).toBe("Office League");
    expect(s.numTeams).toBe(8);
    expect(s.format).toBe("h2h-categories");
    expect(s.season).toBe("2026-27");
    expect(s.currentWeek).toBe(8);
    expect(s.categories.map((c) => c.id)).toEqual(["fg_pct", "ft_pct", "tpm", "pts", "reb", "ast", "stl", "blk", "tov"]);
    expect(s.unsupportedCategories).toEqual(["DD"]);
    expect(s.rosterSlots).toEqual([
      { slot: "PG", count: 1, eligible: ["PG"], active: true },
      { slot: "G", count: 1, eligible: ["PG", "SG"], active: true },
      { slot: "UTIL", count: 2, eligible: "any", active: true },
      { slot: "BN", count: 3, eligible: "any", active: false },
      { slot: "IL", count: 2, eligible: "any", active: false },
    ]);
  });

  it("maps injury designations", () => {
    expect(yahooInjury("", undefined, TODAY).status).toBe("healthy");
    expect(yahooInjury("INJ", "Ankle", TODAY)).toMatchObject({ status: "out", note: "Ankle", source: "yahoo" });
    expect(yahooInjury("GTD", undefined, TODAY).status).toBe("questionable");
    expect(yahooInjury("O-SEASON", undefined, TODAY).status).toBe("out-for-season");
    expect(yahooInjury("WEIRD", undefined, TODAY)).toMatchObject({ status: "unknown", note: "WEIRD" });
  });

  it("parses teams with rosters and detects my team", () => {
    const json = {
      fantasy_content: {
        league: [
          { league_key: "466.l.1234" },
          {
            teams: {
              "0": {
                team: [
                  teamArr("466.l.1234.t.1", "Alpha", "Pat", true),
                  {
                    roster: {
                      coverage_type: "date",
                      "0": {
                        players: {
                          "0": { player: playerArr("466.p.100", "Ann Guard", "GSW", ["PG", "SG"], [{ status: "GTD", injury_note: "Knee" }]) },
                          "1": { player: playerArr("466.p.101", "Ben Big", "NY", ["C"]) },
                          count: 2,
                        },
                      },
                    },
                  },
                ],
              },
              "1": { team: [teamArr("466.l.1234.t.2", "Beta", "Sam", false), { roster: { "0": { players: { count: 0 } } } }] },
              count: 2,
            },
          },
        ],
      },
    };
    const teams = parseTeamsWithRosters(json, TODAY);
    expect(teams).toHaveLength(2);
    expect(teams[0].team).toMatchObject({ id: "y-466.l.1234.t.1", name: "Alpha", manager: "Pat", isMine: true, playerIds: ["y-466.p.100", "y-466.p.101"] });
    expect(teams[1].team.isMine).toBe(false);
    const ann = teams[0].players[0];
    expect(ann).toMatchObject({ name: "Ann Guard", nbaTeam: "GSW", positions: ["PG", "SG"], externalIds: { yahoo: "466.p.100" } });
    expect(ann.injury?.status).toBe("questionable");
    // Yahoo's "NY" normalizes to the standard NYK abbreviation.
    expect(teams[0].players[1].nbaTeam).toBe("NYK");
  });

  it("parses standings", () => {
    const json = {
      fantasy_content: {
        league: [
          {},
          {
            standings: [
              {
                teams: {
                  "0": { team: [teamArr("k.t.1", "Alpha", "Pat", true), { team_standings: { rank: "1", outcome_totals: { wins: "40", losses: "23", ties: "9" }, games_back: "-" } }] },
                  "1": { team: [teamArr("k.t.2", "Beta", "Sam", false), { team_standings: { rank: "2", outcome_totals: { wins: "35", losses: "30", ties: "7" }, games_back: "4.5" } }] },
                  count: 2,
                },
              },
            ],
          },
        ],
      },
    };
    expect(parseStandings(json)).toEqual([
      { teamId: "y-k.t.1", wins: 40, losses: 23, ties: 9, rank: 1, gamesBack: undefined },
      { teamId: "y-k.t.2", wins: 35, losses: 30, ties: 7, rank: 2, gamesBack: 4.5 },
    ]);
  });

  it("parses stat values including composite makes/attempts, ignoring blanks", () => {
    const totals = parseStatValues([
      { stat: { stat_id: "0", value: "10" } },
      { stat: { stat_id: "9004003", value: "80/160" } },
      { stat: { stat_id: "9007006", value: "30/40" } },
      { stat: { stat_id: "12", value: "220" } },
      { stat: { stat_id: "15", value: "-" } },
      { stat: { stat_id: "5", value: ".500" } },
    ]);
    expect(totals).toEqual({ gp: 10, fgm: 80, fga: 160, ftm: 30, fta: 40, pts: 220 });
  });

  it("converts totals to per-game only when games played is known", () => {
    expect(totalsToLine({ pts: 200 })).toBeUndefined();
    expect(totalsToLine({ gp: 0, pts: 10 })).toBeUndefined();
    const line = totalsToLine({ gp: 10, min: 320, pts: 220, oreb: 20, dreb: 60, ast: 50, fgm: 80, fga: 160 })!;
    expect(line.pts).toBe(22);
    expect(line.reb).toBe(8); // derived from OREB + DREB when REB is missing
    expect(line.min).toBe(32);
    expect(line.fga).toBe(16);
  });

  it("finds my matchup on the scoreboard", () => {
    const side = (key: string, name: string, pts: string, completed: number) => ({
      team: [
        teamArr(key, name, "x", false),
        {
          team_stats: { coverage_type: "week", week: "8", stats: [{ stat: { stat_id: "9004003", value: "150/320" } }, { stat: { stat_id: "12", value: pts } }] },
          team_remaining_games: { total: { remaining_games: 10, live_games: 0, completed_games: completed } },
        },
      ],
    });
    const json = {
      fantasy_content: {
        league: [
          {},
          {
            scoreboard: {
              "0": {
                matchups: {
                  "0": { matchup: { week: "8", week_start: "2026-12-07", week_end: "2026-12-13", "0": { teams: { "0": side("k.t.3", "C", "1", 1), "1": side("k.t.4", "D", "2", 2), count: 2 } } } },
                  "1": { matchup: { week: "8", week_start: "2026-12-07", week_end: "2026-12-13", "0": { teams: { "0": side("k.t.2", "Opp", "410", 21), "1": side("k.t.1", "Me", "455", 19), count: 2 } } } },
                  count: 2,
                },
              },
              week: "8",
            },
          },
        ],
      },
    };
    const m = parseMyMatchup(json, "k.t.1")!;
    expect(m).toBeDefined();
    expect(m.week).toBe(8);
    expect(m.weekStart).toBe("2026-12-07");
    expect(m.me).toEqual({ teamId: "y-k.t.1", totals: { fgm: 150, fga: 320, pts: 455 }, gamesPlayed: 19 });
    expect(m.opponent.teamId).toBe("y-k.t.2");
    expect(m.opponent.gamesPlayed).toBe(21);
    expect(m.source).toBe("yahoo");
    expect(parseMyMatchup(json, "k.t.99")).toBeUndefined();
  });

  it("parses players with stats and free agents", () => {
    const json = {
      fantasy_content: {
        league: [
          {},
          {
            players: {
              "0": { player: [...playerArr("p.1", "Cal Wing", "BOS", ["SF"]), { player_stats: { stats: [{ stat: { stat_id: "0", value: "5" } }, { stat: { stat_id: "12", value: "75" } }] } }] },
              count: 1,
            },
          },
        ],
      },
    };
    expect(parsePlayersWithStats(json)).toEqual([{ key: "p.1", totals: { gp: 5, pts: 75 } }]);
    const fa = parseFreeAgents(json, TODAY);
    expect(fa[0]).toMatchObject({ id: "y-p.1", name: "Cal Wing", positions: ["SF"] });
  });

  it("lists the user's leagues", () => {
    const json = {
      fantasy_content: {
        users: {
          "0": {
            user: [
              { guid: "G" },
              {
                games: {
                  "0": {
                    game: [
                      { game_key: "466", code: "nba" },
                      { leagues: { "0": { league: [{ league_key: "466.l.1", name: "One", season: "2026", num_teams: 8, scoring_type: "head" }] }, count: 1 } },
                    ],
                  },
                  count: 1,
                },
              },
            ],
          },
          count: 1,
        },
      },
    };
    expect(parseUserLeagues(json)).toEqual([{ key: "466.l.1", name: "One", season: "2026", numTeams: 8, scoringType: "head" }]);
  });
});

describe("balldontlie mapping", () => {
  it("parses minutes in several formats", () => {
    expect(parseMinutes("34:30")).toBe(34.5);
    expect(parseMinutes("28")).toBe(28);
    expect(parseMinutes(null)).toBe(0);
    expect(parseMinutes("")).toBe(0);
  });

  it("maps a stat row to a game log entry with opponent and result", () => {
    const s: BdlStat = {
      id: 1,
      min: "36:00",
      fgm: 10,
      fga: 20,
      ftm: 5,
      fta: 6,
      fg3m: 3,
      reb: 9,
      ast: 7,
      stl: 2,
      blk: 1,
      turnover: 4,
      pts: 28,
      player: { id: 9 },
      team: { id: 1, abbreviation: "BOS" },
      game: { id: 77, date: "2026-12-10T00:00:00.000Z", home_team_id: 2, visitor_team_id: 1, home_team_score: 101, visitor_team_score: 110 },
    };
    const g = statToGameLog(s, new Map([[2, "NOP"]]));
    expect(g).toMatchObject({ date: "2026-12-10", opponent: "NOP", home: false, result: "W 110-101", min: 36, pts: 28, tov: 4, tpm: 3 });
  });

  it("maps games and injuries", () => {
    const g = gameToNbaGame({ id: 5, date: "2026-12-14", season: 2026, status: "7:30 pm ET", home_team: { id: 1, abbreviation: "GS" }, visitor_team: { id: 2, abbreviation: "LAL" } });
    expect(g).toMatchObject({ id: "bdl-5", date: "2026-12-14", home: "GSW", away: "LAL", source: "balldontlie" });
    expect(mapInjury({ player: { id: 1 }, status: "Out", description: "Hamstring", return_date: "Dec 20" }, TODAY)).toMatchObject({ status: "out", note: "Hamstring · return: Dec 20" });
    expect(mapInjury({ player: { id: 1 }, status: "Day-To-Day" }, TODAY).status).toBe("day-to-day");
  });

  it("labels seasons by start year", () => {
    expect(seasonStartYear("2026-12-13")).toBe(2026);
    expect(seasonStartYear("2027-03-01")).toBe(2026);
    expect(seasonStartYear("2027-10-21")).toBe(2027);
  });
});

describe("session sealing", () => {
  it("round-trips and rejects tampering", () => {
    process.env.SESSION_SECRET = "x".repeat(40);
    const token = seal({ a: 1, b: "two" });
    expect(unseal(token)).toEqual({ a: 1, b: "two" });
    const tampered = token.slice(0, -2) + (token.endsWith("A") ? "BB" : "AA");
    expect(unseal(tampered)).toBeUndefined();
  });
});
