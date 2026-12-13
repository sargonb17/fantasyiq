import { describe, expect, it } from "vitest";
import {
  canonicalHeader,
  parseGameLogCsv,
  parseInjury,
  parsePlayersCsv,
  parsePositions,
  parseScheduleCsv,
  toIsoDate,
  applyGameLog,
  PLAYER_CSV_TEMPLATE,
} from "@/lib/import/csv";

describe("csv headers", () => {
  it("maps aliases and window prefixes", () => {
    expect(canonicalHeader("3PTM")).toEqual({ key: "tpm" });
    expect(canonicalHeader("FG%")).toEqual({ key: "fg_pct" });
    expect(canonicalHeader("L14_PTS")).toEqual({ key: "pts", window: "l14" });
    expect(canonicalHeader("last 7 reb")).toEqual({ key: "reb", window: "l7" });
    expect(canonicalHeader("Player")).toEqual({ key: "name" });
    expect(canonicalHeader("TO")).toEqual({ key: "tov" });
  });
  it("parses positions and injuries", () => {
    expect(parsePositions("PG/SG")).toEqual(["PG", "SG"]);
    expect(parsePositions("G, F")).toEqual(["PG", "SG", "SF", "PF"]);
    expect(parseInjury("GTD")).toBe("questionable");
    expect(parseInjury("O")).toBe("out");
    expect(parseInjury("DTD")).toBe("day-to-day");
    expect(parseInjury("")).toBe("healthy");
  });
  it("parses dates", () => {
    expect(toIsoDate("12/5/2026")).toBe("2026-12-05");
    expect(toIsoDate("2026-12-05")).toBe("2026-12-05");
  });
});

describe("player csv", () => {
  it("parses the template with season and L14 windows", () => {
    const r = parsePlayersCsv(PLAYER_CSV_TEMPLATE, "2026-12-13");
    expect(r.issues).toEqual([]);
    expect(r.rows).toHaveLength(1);
    const p = r.rows[0].player;
    expect(p.nbaTeam).toBe("BOS");
    expect(p.positions).toEqual(["PG", "SG"]);
    expect(p.stats.season?.pts).toBe(22.9);
    expect(p.stats.l14?.pts).toBe(24.3);
    expect(p.injury?.status).toBe("healthy");
    expect(r.rows[0].fantasyTeam).toBe("My Team");
    expect(r.detectedWindows.sort()).toEqual(["l14", "season"]);
  });
  it("derives makes from percentages and handles free agents", () => {
    const csv = "Player,Team,Pos,Owner,PTS,FG%,FGA,FT%,FTA\nJane Doe,GS,C,FA,10,50%,10,0.8,5";
    const r = parsePlayersCsv(csv, "2026-12-13");
    const p = r.rows[0].player;
    expect(p.nbaTeam).toBe("GSW");
    expect(p.stats.season?.fgm).toBe(5);
    expect(p.stats.season?.ftm).toBe(4);
    expect(r.rows[0].fantasyTeam).toBeNull();
  });
  it("reports a missing name column", () => {
    const r = parsePlayersCsv("Foo,Bar\n1,2", "2026-12-13");
    expect(r.rows).toHaveLength(0);
    expect(r.issues[0].message).toMatch(/Name/);
  });
});

describe("game log csv", () => {
  it("groups by player and computes windows", () => {
    const csv = [
      "Player,Date,Opp,MIN,FGM,FGA,FTM,FTA,3PM,PTS,REB,AST,STL,BLK,TO",
      "A B,2026-12-12,@NYK,30,10,20,5,5,2,27,8,4,1,1,2",
      "A B,2026-12-01,BOS,30,6,12,2,2,0,14,6,2,0,0,1",
      "A B,2026-11-01,MIA,30,6,12,2,2,0,14,6,2,0,0,1",
    ].join("\n");
    const r = parseGameLogCsv(csv);
    const rec = r.byPlayer.get("ab")!;
    expect(rec.games).toHaveLength(3);
    expect(rec.games[0].home).toBe(false);
    const p = applyGameLog({ id: "x", name: "A B", nbaTeam: "LAL", positions: ["SF"], stats: {} }, rec.games, "2026-12-13");
    expect(p.stats.season?.gp).toBe(3);
    expect(p.stats.l7?.gp).toBe(1);
    expect(p.stats.l7?.pts).toBe(27);
    expect(p.stats.l14?.gp).toBe(2);
    expect(p.stats.l30?.gp).toBe(2);
  });
});

describe("schedule csv", () => {
  it("parses games", () => {
    const r = parseScheduleCsv("Date,Visitor,Home\n12/15/2026,NY,BOS");
    expect(r.games[0]).toMatchObject({ date: "2026-12-15", away: "NYK", home: "BOS" });
  });
});
