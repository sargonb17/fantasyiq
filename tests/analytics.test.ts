import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, EMPTY_LINE, NINE_CAT } from "@/lib/domain/defaults";
import type { FantasyTeam, Player, Position, StatLine } from "@/lib/domain/types";
import { categoryWinProb, expectedCategoryWins, normCdf } from "@/lib/analytics/h2h";
import { LeagueModel, type LeagueData } from "@/lib/analytics/model";
import { positionalReport } from "@/lib/analytics/positions";
import { analyzeRoster } from "@/lib/analytics/roster";
import { evaluateTrade } from "@/lib/analytics/trade";
import { findTrades } from "@/lib/analytics/finder";
import { rankFreeAgents } from "@/lib/analytics/waivers";
import { projectMatchup } from "@/lib/analytics/matchup";
import { windowsFromGameLog, categoryValue } from "@/lib/analytics/stats";
import { playerZ, buildBaseline } from "@/lib/analytics/valuation";
import { generateSampleLeague } from "@/lib/domain/sample";

function line(p: Partial<StatLine>): StatLine {
  return { ...EMPTY_LINE, gp: 20, min: 30, fga: 12, fgm: 5.5, fta: 4, ftm: 3.2, ...p };
}
function player(id: string, pos: Position[], l: Partial<StatLine>, team = "BOS"): Player {
  return { id, name: id, nbaTeam: team, positions: pos, stats: { season: line(l) }, injury: { status: "healthy" } };
}

/** Two archetypes: bigs (REB/BLK/FG%) and guards (AST/3PM/STL/FT%). */
export function league(): LeagueData {
  const players: Record<string, Player> = {};
  const add = (p: Player) => (players[p.id] = p);
  const big = (id: string, k = 1) => add(player(id, ["C"], { pts: 14 * k, reb: 11 * k, ast: 2, stl: 0.7, blk: 1.8 * k, tov: 1.6, tpm: 0.2, fgm: 6.5, fga: 11, ftm: 2, fta: 3.2 }));
  const guard = (id: string, k = 1) => add(player(id, ["PG", "SG"], { pts: 18 * k, reb: 3.5, ast: 7 * k, stl: 1.5 * k, blk: 0.3, tov: 2.8, tpm: 2.6 * k, fgm: 6.3, fga: 14.5, ftm: 3.8, fta: 4.3 }));
  const wing = (id: string, k = 1) => add(player(id, ["SF", "PF"], { pts: 15 * k, reb: 6 * k, ast: 3, stl: 1.1, blk: 0.7, tov: 1.6, tpm: 1.7, fgm: 5.6, fga: 12, ftm: 2.5, fta: 3.1 }));
  // My team: guard-heavy (weak REB/BLK). Partner: big-heavy (weak AST/3PM).
  for (let i = 0; i < 4; i++) guard(`mg${i}`);
  for (let i = 0; i < 4; i++) wing(`mw${i}`);
  big("mb0", 0.9);
  big("mb1", 0.9);
  for (let i = 0; i < 4; i++) big(`pb${i}`);
  for (let i = 0; i < 4; i++) wing(`pw${i}`);
  guard("pg0", 0.9);
  guard("pg1", 0.9);
  // Balanced third team.
  for (let i = 0; i < 3; i++) guard(`tg${i}`);
  for (let i = 0; i < 4; i++) wing(`tw${i}`);
  for (let i = 0; i < 3; i++) big(`tb${i}`);
  // Free agents.
  big("fa-big", 0.85);
  guard("fa-guard", 0.6);
  wing("fa-wing", 0.8);
  const ids = (pfx: string) => Object.keys(players).filter((k) => k.startsWith(pfx));
  const teams: FantasyTeam[] = [
    { id: "me", name: "Me", playerIds: ids("m"), isMine: true },
    { id: "p", name: "Partner", playerIds: ids("p"), isMine: false },
    { id: "t", name: "Third", playerIds: ids("t"), isMine: false },
  ];
  return { settings: { ...DEFAULT_SETTINGS, teamCount: 3 }, players, teams, standings: [], schedule: [] };
}

describe("h2h math", () => {
  it("normal cdf", () => {
    expect(normCdf(0)).toBeCloseTo(0.5, 4);
    expect(normCdf(1.96)).toBeCloseTo(0.975, 2);
    expect(normCdf(-1.96)).toBeCloseTo(0.025, 2);
  });
  it("turnovers: fewer is better", () => {
    const to = NINE_CAT.find((c) => c.id === "tov")!;
    expect(categoryWinProb(to, { tov: 40 }, { tov: 60 })).toBeGreaterThan(0.9);
  });
  it("percentages use makes/attempts", () => {
    const fg = NINE_CAT.find((c) => c.id === "fg_pct")!;
    expect(categoryValue(fg, { fgm: 50, fga: 100 })).toBe(0.5);
    expect(categoryWinProb(fg, { fgm: 50, fga: 100 }, { fgm: 45, fga: 100 })).toBeGreaterThan(0.9);
  });
  it("identical teams split every category", () => {
    const t = { pts: 500, reb: 200, ast: 100, stl: 30, blk: 20, tov: 50, tpm: 40, fgm: 180, fga: 380, ftm: 80, fta: 100 };
    expect(expectedCategoryWins(NINE_CAT, t, t).total).toBeCloseTo(4.5, 5);
  });
});

describe("valuation", () => {
  it("volume-weights percentage z-scores", () => {
    const fg = [NINE_CAT[0]];
    const ps = [
      player("hiVol", ["C"], { fgm: 10, fga: 18 }),
      player("loVol", ["C"], { fgm: 2.8, fga: 5 }),
      player("bad", ["C"], { fgm: 5, fga: 13 }),
      player("avg", ["C"], { fgm: 5.5, fga: 12 }),
    ];
    const base = buildBaseline(ps, fg, "season");
    const z = (p: Player) => playerZ(p.stats.season, fg, base).fg_pct;
    // Same ~55.6% shooting but much higher volume => bigger positive impact.
    expect(z(ps[0])).toBeGreaterThan(z(ps[1]));
    expect(z(ps[2])).toBeLessThan(0);
  });
});

describe("roster analysis", () => {
  it("identifies guard-heavy strengths and big-man weaknesses", () => {
    const m = new LeagueModel(league());
    const a = analyzeRoster(m)!;
    const weak = a.weaknesses.map((c) => c.cat.id);
    const strong = a.strengths.map((c) => c.cat.id);
    expect(weak).toContain("reb");
    expect(weak).toContain("blk");
    expect(strong).toContain("ast");
    expect(strong).toContain("tpm");
    expect(a.players).toHaveLength(10);
    expect(a.players.some((p) => p.tag === "protect")).toBe(true);
    expect(a.players.some((p) => p.tag === "expendable")).toBe(true);
  });
});

describe("trade evaluation", () => {
  it("guard-for-big moves the right categories in both directions", () => {
    const m = new LeagueModel(league());
    const ev = evaluateTrade(m, { myTeamId: "me", partnerTeamId: "p", give: ["mg0"], get: ["pb0"] });
    const cat = (id: string) => ev.me.categories.find((c) => c.cat.id === id)!;
    expect(cat("reb").delta).toBeGreaterThan(0);
    expect(cat("ast").delta).toBeLessThan(0);
    expect(cat("reb").winProbAfter).toBeGreaterThan(cat("reb").winProbBefore);
    // Moving toward balance isn't automatically good in H2H: the delta is whatever the category model says.
    expect(ev.me.delta).toBeCloseTo(ev.me.h2hAfter - ev.me.h2hBefore, 6);
    expect(ev.partner.categories.find((c) => c.cat.id === "ast")!.winProbAfter).toBeGreaterThan(
      ev.partner.categories.find((c) => c.cat.id === "ast")!.winProbBefore,
    );
    expect(ev.gained.reb).toBeCloseTo(11, 5);
    expect(ev.lost.ast).toBeCloseTo(7, 5);
    expect(ev.summary).toMatch(/Expected categories won/);
  });
  it("handles uneven trades (2-for-1) with roster normalization", () => {
    const m = new LeagueModel(league());
    const ev = evaluateTrade(m, { myTeamId: "me", partnerTeamId: "p", give: ["mg0", "mg1"], get: ["pb0"] });
    expect(ev.me.rosterNote).toMatch(/replacement-level/);
    expect(ev.partner.rosterNote).toMatch(/dropping/);
  });
  it("is not fooled by total points: a points-heavy deal that guts a priority category is penalized", () => {
    const d = league();
    // A scorer with lots of points but nothing else.
    d.players.pscorer = player("pscorer", ["SF"], { pts: 28, reb: 2, ast: 1, stl: 0.3, blk: 0.1, tov: 3.5, tpm: 1, fgm: 9, fga: 24, ftm: 7, fta: 9 });
    d.teams[1].playerIds.push("pscorer");
    const m = new LeagueModel(d);
    const ev = evaluateTrade(m, { myTeamId: "me", partnerTeamId: "p", give: ["mb0"], get: ["pscorer"] });
    expect((ev.gained.pts ?? 0) - (ev.lost.pts ?? 0)).toBeGreaterThan(10);
    expect(ev.me.categories.find((c) => c.cat.id === "reb")!.winProbAfter).toBeLessThan(
      ev.me.categories.find((c) => c.cat.id === "reb")!.winProbBefore,
    );
    expect(["marginal", "decline", "strong-decline"]).toContain(ev.verdict);
  });
});

describe("trade finder", () => {
  it("finds complementary trades that help both sides", () => {
    const m = new LeagueModel(league());
    const ideas = findTrades(m);
    expect(ideas.length).toBeGreaterThan(0);
    const top = ideas[0];
    expect(top.evaluation.me.weightedDelta).toBeGreaterThan(0);
    expect(top.evaluation.partner.delta).toBeGreaterThanOrEqual(-0.05);
  });
  it("respects untouchable players", () => {
    const m = new LeagueModel(league());
    const ideas = findTrades(m, { untouchable: ["mg0", "mg1", "mg2", "mg3"] });
    for (const i of ideas) for (const g of i.give) expect(g.startsWith("mg")).toBe(false);
  });
});

describe("positional report", () => {
  it("detects unfillable slots", () => {
    const ps = ["a", "b", "c"].map((id) => player(id, ["PG"], {}));
    const r = positionalReport(ps, DEFAULT_SETTINGS.rosterSlots);
    expect(r.unfilled).toContain("C");
    expect(r.depth.PG).toBe(3);
  });
});

describe("waivers & matchup on sample league", () => {
  const data = generateSampleLeague("2026-12-10");
  const m = new LeagueModel(data);
  it("ranks free agents with upcoming games from the schedule", () => {
    const fa = rankFreeAgents(m, data.schedule, { today: "2026-12-10" });
    expect(fa.length).toBeGreaterThan(10);
    expect(fa[0].upcomingGames).toBeDefined();
    expect(fa[0].overall).toBeGreaterThanOrEqual(fa[1].overall);
  });
  it("projects the matchup and adding a streamer increases counting stats", () => {
    const base = projectMatchup(m, data.matchup, data.schedule, { from: "2026-12-10" })!;
    const fa = rankFreeAgents(m, data.schedule, { today: "2026-12-10" }).find((c) => (c.upcomingGames ?? 0) > 0)!;
    const withAdd = projectMatchup(m, data.matchup, data.schedule, { from: "2026-12-10", added: [fa.player.id] })!;
    const pts = (p: typeof base) => p.categories.find((c) => c.cat.id === "pts")!.mineProjected;
    expect(pts(withAdd)).toBeGreaterThan(pts(base));
    expect(base.categories).toHaveLength(9);
    expect(base.scheduleBasis).toBe("schedule");
  });
});

describe("game log windows", () => {
  it("uses calendar windows", () => {
    const g = (date: string, pts: number) => ({ date, opponent: "X", home: true, min: 30, pts, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, tpm: 0, fgm: 0, fga: 0, ftm: 0, fta: 0 });
    const w = windowsFromGameLog([g("2026-12-12", 30), g("2026-12-01", 10), g("2026-12-20", 99)], "2026-12-13");
    expect(w.season?.gp).toBe(2); // future game excluded
    expect(w.l7?.pts).toBe(30);
    expect(w.l14?.pts).toBe(20);
  });
});
