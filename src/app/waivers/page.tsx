"use client";

import { useMemo, useState } from "react";
import { PlayerLink } from "@/components/player/PlayerLink";
import { Badge, ButtonLink, Card, EmptyState, Notice, PageHeader, Segmented, Select, ZChip, cn, signed } from "@/components/ui";
import { addDays, hasScheduleCoverage } from "@/lib/analytics/schedule";
import { isUnavailable } from "@/lib/analytics/stats";
import { rankFreeAgents, streamingTargets, type WaiverCandidate } from "@/lib/analytics/waivers";
import { POSITIONS, type Position } from "@/lib/domain/types";
import { useModel, useToday } from "@/lib/store/hooks";

function TopList({ title, items, metric }: { title: string; items: WaiverCandidate[]; metric: (c: WaiverCandidate) => string }) {
  return (
    <Card title={title} bodyClassName="p-3">
      {items.length ? (
        <ol className="space-y-2">
          {items.map((c, i) => (
            <li key={c.player.id} className="flex items-center justify-between gap-2 text-xs">
              <span className="flex min-w-0 items-center gap-2">
                <span className="w-3 text-ink-3">{i + 1}</span>
                <PlayerLink player={c.player} />
              </span>
              <span className="shrink-0 tabular text-ink-2">{metric(c)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-xs text-ink-3">No candidates.</p>
      )}
    </Card>
  );
}

export default function WaiversPage() {
  const model = useModel();
  const today = useToday();
  const [horizon, setHorizon] = useState<"7" | "14">("7");
  const [cat, setCat] = useState<string>("overall");
  const [pos, setPos] = useState<Position | "all">("all");
  const [hideInjured, setHideInjured] = useState(true);
  const [minMin, setMinMin] = useState(0);

  const all = useMemo(
    () => rankFreeAgents(model, model.data.schedule, { today, horizonDays: Number(horizon), impactTopN: 25 }),
    [model, today, horizon],
  );
  const scheduleKnown = hasScheduleCoverage(model.data.schedule, today, addDays(today, Number(horizon) - 1));

  const filtered = useMemo(() => {
    let list = all.filter((c) => (pos === "all" || c.player.positions.includes(pos)) && (!hideInjured || !isUnavailable(c.player)));
    if (minMin > 0) list = list.filter((c) => (model.line(c.player.id)?.min ?? 0) >= minMin);
    if (cat !== "overall") list = [...list].sort((a, b) => (b.z[cat] ?? 0) - (a.z[cat] ?? 0));
    return list;
  }, [all, pos, hideInjured, minMin, cat, model]);

  const healthy = all.filter((c) => !isUnavailable(c.player));
  const byCat = (id: string) => [...healthy].sort((a, b) => (b.z[id] ?? 0) - (a.z[id] ?? 0)).slice(0, 5);
  const per = (c: WaiverCandidate, stat: "pts" | "reb" | "ast" | "stl") => {
    const l = model.line(c.player.id);
    return l ? `${(l[stat] as number).toFixed(1)}/g` : "—";
  };
  const streams = streamingTargets(healthy, Number(horizon) >= 14 ? 6 : 3).slice(0, 5);
  const hasCat = (id: string) => model.cats.some((c) => c.id === id);

  if (all.length === 0) {
    return (
      <div>
        <PageHeader title="Waiver Wire Scout" />
        <EmptyState title="No free agents to scout" action={<ButtonLink href="/data">Import players</ButtonLink>}>
          Free agents are players in your data who aren&apos;t on any fantasy roster. Import them from Yahoo (top available players), a CSV with Owner = FA, or add them manually.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Waiver Wire Scout"
        description="Free agents ranked by recent form blended with season value, minutes trends, upcoming games and how well they fill your team's category needs."
        actions={
          <Segmented
            size="sm"
            value={horizon}
            onChange={setHorizon}
            options={[
              { value: "7", label: "Next 7 days" },
              { value: "14", label: "Next 14 days" },
            ]}
          />
        }
      />
      {!scheduleKnown && <Notice tone="warn">No NBA schedule data for this window, so upcoming games aren&apos;t factored in. Connect the stats provider or import a schedule CSV.</Notice>}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <TopList title="Best overall pickups" items={healthy.slice(0, 5)} metric={(c) => (c.h2hGain !== undefined ? `${signed(c.h2hGain)} cats` : c.overall.toFixed(1))} />
        {hasCat("reb") && <TopList title="Best rebounders" items={byCat("reb")} metric={(c) => per(c, "reb")} />}
        {hasCat("pts") && <TopList title="Best scorers" items={byCat("pts")} metric={(c) => per(c, "pts")} />}
        {hasCat("ast") && <TopList title="Best assist specialists" items={byCat("ast")} metric={(c) => per(c, "ast")} />}
        {hasCat("stl") && <TopList title="Best steals specialists" items={byCat("stl")} metric={(c) => per(c, "stl")} />}
        <TopList
          title={`Streaming (${horizon}-day window)`}
          items={streams}
          metric={(c) => (c.upcomingGames !== undefined ? `${c.upcomingGames} games` : "—")}
        />
      </div>

      <Card bodyClassName="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <span className="text-xs text-ink-3">Sort by</span>
          <Select value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="overall">Overall fit</option>
            {model.cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
          <Select value={pos} onChange={(e) => setPos(e.target.value as Position | "all")}>
            <option value="all">All positions</option>
            {POSITIONS.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
          <Select value={minMin} onChange={(e) => setMinMin(Number(e.target.value))}>
            <option value={0}>Any minutes</option>
            <option value={15}>15+ MPG</option>
            <option value={20}>20+ MPG</option>
            <option value={25}>25+ MPG</option>
          </Select>
          <label className="flex items-center gap-1.5 text-xs text-ink-2">
            <input type="checkbox" checked={hideInjured} onChange={(e) => setHideInjured(e.target.checked)} className="accent-[#338ced]" />
            Hide players ruled out
          </label>
          <span className="ml-auto text-[11px] text-ink-3">{filtered.length} players</span>
        </div>
        <div className="max-h-[70vh] overflow-auto">
          <table className="stat-table">
            <thead>
              <tr>
                <th>Player</th>
                <th title="Games in the selected window">Games</th>
                <th>MIN</th>
                <th title="Minutes per game, last 14 days vs season">Trend</th>
                {model.cats.map((c) => (
                  <th key={c.id} className={cn(cat === c.id && "!text-accent")}>
                    {c.label}
                  </th>
                ))}
                <th title="Season z-score total">Season</th>
                <th title="Last-14 z-score total">Recent</th>
                <th title="Expected weekly categories gained if added in place of your lowest-impact player">Impact</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.player.id}>
                  <td className="min-w-[180px]">
                    <PlayerLink player={c.player} />
                  </td>
                  <td>{c.upcomingGames ?? "—"}</td>
                  <td>{model.line(c.player.id)?.min.toFixed(1) ?? "—"}</td>
                  <td className={c.minutesTrend === undefined ? "text-ink-3" : c.minutesTrend >= 2 ? "text-good" : c.minutesTrend <= -2 ? "text-bad" : "text-ink-3"}>
                    {c.minutesTrend === undefined ? "—" : signed(c.minutesTrend, 1)}
                  </td>
                  {model.cats.map((cc) => (
                    <td key={cc.id}>
                      <ZChip z={c.z[cc.id] ?? 0} />
                    </td>
                  ))}
                  <td>{c.seasonZ.toFixed(1)}</td>
                  <td>{c.recentZ?.toFixed(1) ?? "—"}</td>
                  <td className={c.h2hGain === undefined ? "text-ink-3" : c.h2hGain > 0 ? "text-good" : "text-bad"}>{c.h2hGain !== undefined ? signed(c.h2hGain) : "—"}</td>
                  <td className="max-w-[260px] whitespace-normal text-left text-[11px] text-ink-3">
                    {c.flags.length ? c.flags.join(" · ") : ""}
                    {c.player.percentOwned !== undefined && <Badge className="ml-1">{c.player.percentOwned}% rostered</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="border-t border-line px-3 py-2 text-[11px] text-ink-3">
          Category chips are z-scores of a recency-weighted blend (season 45%, L30 20%, L14 20%, L7 15%). Impact is computed for the top 25 by overall fit.
        </div>
      </Card>
    </div>
  );
}
