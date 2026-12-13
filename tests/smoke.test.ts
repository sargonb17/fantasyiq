import { describe, expect, it } from "vitest";
import { generateSampleLeague } from "@/lib/domain/sample";
import { LeagueModel } from "@/lib/analytics/model";
import { analyzeRoster } from "@/lib/analytics/roster";
import { findTrades } from "@/lib/analytics/finder";
import { rankFreeAgents } from "@/lib/analytics/waivers";
import { projectMatchup } from "@/lib/analytics/matchup";

describe("sample league end-to-end", () => {
  it("runs all analyzers", () => {
    const data = generateSampleLeague("2026-12-13");
    const m = new LeagueModel(data, "season");
    const a = analyzeRoster(m)!;
    console.log("h2h", a.h2hAvgWins.toFixed(2), a.categories.map(c => `${c.cat.label}:${c.winProb.toFixed(2)}${c.rank ? "#" + c.rank : ""}`).join(" "));
    console.log(a.players.map(p => `${m.player(p.playerId)!.name}:${p.marginalWins}:${p.tag}`).join("\n"));
    let t = Date.now();
    const ideas = findTrades(m);
    console.log("finder ms", Date.now() - t, ideas.length);
    for (const i of ideas.slice(0, 4)) console.log(i.partner.name, i.give.map(id => m.player(id)!.name), "for", i.get.map(id => m.player(id)!.name), i.evaluation.summary, i.rationale);
    t = Date.now();
    const fa = rankFreeAgents(m, data.schedule, { today: "2026-12-13" });
    console.log("fa ms", Date.now() - t, fa.slice(0, 5).map(c => `${c.player.name} ${c.overall} ${c.h2hGain} ${c.flags.join(";")}`));
    const mp = projectMatchup(m, data.matchup, data.schedule, { from: "2026-12-13" })!;
    console.log(mp.expectedWins, mp.categories.map(c => `${c.cat.label} ${c.mineProjected.toFixed(2)} v ${c.oppProjected.toFixed(2)} ${c.winProb.toFixed(2)} ${c.stance}`));
    expect(a.categories.length).toBe(9);
  });
});
