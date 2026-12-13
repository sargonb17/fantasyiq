"use client";

import { useMemo, useState } from "react";
import { Lock, LockOpen, ShieldCheck, Shuffle, TrendingDown, TrendingUp } from "lucide-react";
import { CategoryBars } from "@/components/charts/CategoryBars";
import { PlayerLink } from "@/components/player/PlayerLink";
import { StatTable, type Column } from "@/components/player/StatTable";
import { Badge, ButtonLink, Card, EmptyState, Notice, PageHeader, Segmented, Stat, cn, signed } from "@/components/ui";
import { LeagueModel, type ModelWindow } from "@/lib/analytics/model";
import { analyzeRoster } from "@/lib/analytics/roster";
import { formatCategory } from "@/lib/analytics/stats";
import { STAT_WINDOWS, WINDOW_LABEL } from "@/lib/domain/types";
import { useModel } from "@/lib/store/hooks";
import { useApp } from "@/lib/store/store";
import { WINDOW_OPTIONS } from "@/components/layout/AppShell";

const TAG_STYLE = {
  protect: { tone: "accent" as const, label: "Protect" },
  core: { tone: "neutral" as const, label: "Core" },
  expendable: { tone: "warn" as const, label: "Expendable" },
  neutral: { tone: "neutral" as const, label: "—" },
};

export default function RosterPage() {
  const globalWindow = useApp((s) => s.window);
  const [win, setWin] = useState<ModelWindow>(globalWindow);
  const [view, setView] = useState<"stats" | "z" | "windows">("stats");
  const model = useModel(win);
  const untouchable = useApp((s) => s.untouchable);
  const toggleUntouchable = useApp((s) => s.toggleUntouchable);
  const analysis = useMemo(() => analyzeRoster(model), [model]);
  const my = model.myTeam;
  const players = (my?.playerIds ?? []).map((id) => model.data.players[id]).filter(Boolean);

  // Per-window models for the "all windows" view.
  const windowModels = useMemo(
    () => (view === "windows" ? Object.fromEntries(STAT_WINDOWS.map((w) => [w, new LeagueModel(model.data, w)])) : {}),
    [view, model.data],
  ) as Record<string, LeagueModel>;

  const injuryCol: Column[] = useMemo(
    () => [
      {
        key: "status",
        label: "Status",
        render: (p) => (
          <span className="text-ink-3">{p.injury && p.injury.status !== "healthy" ? p.injury.status.replace(/-/g, " ") : p.injury ? "healthy" : "—"}</span>
        ),
      },
    ],
    [],
  );

  if (!analysis || !my) {
    return (
      <div>
        <PageHeader title="Roster Analyzer" />
        <EmptyState title="No roster to analyze" action={<ButtonLink href="/data">Add your roster</ButtonLink>}>
          Import from Yahoo, upload a CSV, or enter your players manually.
        </EmptyState>
      </div>
    );
  }

  const byTag = (tag: string) => analysis.players.filter((p) => p.tag === tag).sort((a, b) => b.marginalWins - a.marginalWins);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Roster Analyzer"
        description={`How ${my.name} stacks up in every category, and which players drive (or don't drive) your weekly results.`}
        actions={<Segmented size="sm" value={win} onChange={setWin} options={WINDOW_OPTIONS} />}
      />
      {analysis.synthetic && (
        <Notice tone="info">
          Other teams&apos; rosters aren&apos;t loaded, so comparisons use a synthetic average team built from the player pool. Add league rosters for real ranks.
        </Notice>
      )}

      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <Stat label="Expected cats / week" value={analysis.h2hAvgWins.toFixed(2)} sub={`of ${model.cats.length} vs ${analysis.synthetic ? "average team" : "avg league opponent"}`} />
        </Card>
        <Card>
          <Stat label="Strengths" value={analysis.strengths.length} sub={analysis.strengths.map((c) => c.cat.label).join(", ") || "None"} tone="good" />
        </Card>
        <Card>
          <Stat label="Weaknesses" value={analysis.weaknesses.length} sub={analysis.weaknesses.map((c) => c.cat.label).join(", ") || "None"} tone="bad" />
        </Card>
        <Card>
          <Stat label="Surplus categories" value={analysis.surplusCats.length} sub={analysis.surplusCats.map((id) => model.cats.find((c) => c.id === id)?.label).join(", ") || "None — no clear trade surplus"} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card title="Category outlook" subtitle="Weekly win odds vs an average opponent (FantasyIQ estimate)" className="lg:col-span-2">
          <CategoryBars data={analysis.categories.map((c) => ({ id: c.cat.id, label: c.cat.label, winProb: c.winProb, rank: c.rank }))} />
        </Card>
        <Card title="Category detail" className="lg:col-span-3" bodyClassName="p-0">
          <table className="stat-table">
            <thead>
              <tr>
                <th>Category</th>
                <th title="Projected weekly total from per-game stats × ~3.5 games">Weekly proj.</th>
                <th>League rank</th>
                <th title="Sum of player z-scores">Team z</th>
                <th>Win odds</th>
                <th>Read</th>
              </tr>
            </thead>
            <tbody>
              {analysis.categories.map((c) => {
                const pri = model.data.settings.primaryPriorities.includes(c.cat.id) ? "1°" : model.data.settings.secondaryPriorities.includes(c.cat.id) ? "2°" : "";
                return (
                  <tr key={c.cat.id}>
                    <td className="font-medium">
                      {c.cat.label} {pri && <span className="ml-1 text-[10px] text-accent">{pri} priority</span>}
                    </td>
                    <td>{formatCategory(c.cat, c.value)}</td>
                    <td>{c.rank ? `${c.rank} / ${c.teams}` : "—"}</td>
                    <td>{signed(c.zSum, 1)}</td>
                    <td>{Math.round(c.winProb * 100)}%</td>
                    <td>
                      {c.surplus ? (
                        <Badge tone="accent">Surplus</Badge>
                      ) : c.label === "strength" ? (
                        <Badge tone="good">
                          <TrendingUp size={10} /> Strength
                        </Badge>
                      ) : c.label === "weakness" ? (
                        <Badge tone="bad">
                          <TrendingDown size={10} /> Weakness
                        </Badge>
                      ) : (
                        <Badge>Neutral</Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      </div>

      {analysis.redundancy.length > 0 && (
        <Card title={<span className="flex items-center gap-1.5"><Shuffle size={14} /> Redundant production</span>}>
          <ul className="space-y-2 text-[13px] text-ink-2">
            {analysis.redundancy.map((r) => (
              <li key={r.catIds.join()}>
                {r.note}{" "}
                <span className="text-ink-3">({r.playerIds.map((id) => model.data.players[id]?.name).join(", ")})</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {(["protect", "core", "expendable"] as const).map((tag) => (
          <Card
            key={tag}
            title={
              <span className="flex items-center gap-1.5">
                {tag === "protect" ? <ShieldCheck size={14} className="text-accent" /> : tag === "expendable" ? <Shuffle size={14} className="text-warn" /> : null}
                {tag === "protect" ? "Protect" : tag === "core" ? "Core contributors" : "Expendable / trade assets"}
              </span>
            }
            subtitle={
              tag === "protect"
                ? "Highest impact on your weekly category wins"
                : tag === "expendable"
                  ? "Lowest impact, or value concentrated in categories you already win"
                  : "Solid contributors"
            }
          >
            {byTag(tag).length ? (
              <ul className="space-y-3">
                {byTag(tag).map((pv) => {
                  const p = model.data.players[pv.playerId];
                  const locked = untouchable.includes(pv.playerId);
                  return (
                    <li key={pv.playerId} className="text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <PlayerLink player={p} />
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className={cn("tabular", pv.marginalWins >= 0 ? "text-ink-2" : "text-bad")} title="Expected category wins per week over a replacement-level free agent">
                            {signed(pv.marginalWins)} cats
                          </span>
                          <button
                            onClick={() => toggleUntouchable(pv.playerId)}
                            className={cn("rounded p-1", locked ? "text-accent" : "text-ink-3 hover:text-ink")}
                            title={locked ? "Untouchable — excluded from trade finder" : "Mark untouchable (exclude from trade finder)"}
                            aria-label={locked ? "Unlock player" : "Lock player"}
                          >
                            {locked ? <Lock size={12} /> : <LockOpen size={12} />}
                          </button>
                        </div>
                      </div>
                      <ul className="mt-1 space-y-0.5 pl-9 text-ink-3">
                        {pv.reasons.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-xs text-ink-3">None.</p>
            )}
          </Card>
        ))}
      </div>

      <Card
        title="Roster stats"
        subtitle={view === "windows" ? "Value (z-score total) and minutes in each window — spot risers and fallers" : `Per-game ${win === "blend" ? "blended" : WINDOW_LABEL[win as keyof typeof WINDOW_LABEL]} stats`}
        action={
          <Segmented
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { value: "stats", label: "Per game" },
              { value: "z", label: "Z-scores" },
              { value: "windows", label: "All windows" },
            ]}
          />
        }
        bodyClassName="p-0"
      >
        {view === "windows" ? (
          <div className="overflow-x-auto">
            <table className="stat-table">
              <thead>
                <tr>
                  <th>Player</th>
                  {STAT_WINDOWS.map((w) => (
                    <th key={w} colSpan={3} className="!text-center">
                      {WINDOW_LABEL[w]}
                    </th>
                  ))}
                  <th>Status</th>
                </tr>
                <tr>
                  <th />
                  {STAT_WINDOWS.flatMap((w) => [
                    <th key={w + "gp"}>GP</th>,
                    <th key={w + "min"}>MIN</th>,
                    <th key={w + "v"}>Value</th>,
                  ])}
                  <th />
                </tr>
              </thead>
              <tbody>
                {players.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <PlayerLink player={p} />
                    </td>
                    {STAT_WINDOWS.flatMap((w) => {
                      const l = p.stats[w];
                      return [
                        <td key={w + "gp"} className="text-ink-3">{l?.gp ?? "—"}</td>,
                        <td key={w + "min"}>{l ? l.min.toFixed(1) : "—"}</td>,
                        <td key={w + "v"} className="font-medium">{l ? windowModels[w].value(p.id).total.toFixed(1) : "—"}</td>,
                      ];
                    })}
                    <td className="text-ink-3">{p.injury?.status ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <StatTable players={players} model={model} mode={view} extraColumns={injuryCol} />
        )}
      </Card>
    </div>
  );
}
