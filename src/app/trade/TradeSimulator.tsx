"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowLeftRight, Bot, RotateCcw } from "lucide-react";
import { WINDOW_OPTIONS } from "@/components/layout/AppShell";
import { CategoryBars } from "@/components/charts/CategoryBars";
import { PlayerLink } from "@/components/player/PlayerLink";
import { Badge, Button, ButtonLink, Card, EmptyState, Notice, PageHeader, Segmented, Select, Stat, cn, signed } from "@/components/ui";
import type { ModelWindow } from "@/lib/analytics/model";
import { evaluateTrade, type TradeEvaluation } from "@/lib/analytics/trade";
import { formatCategory } from "@/lib/analytics/stats";
import type { FantasyTeam, Player, StatKey } from "@/lib/domain/types";
import { POSITIONS } from "@/lib/domain/types";
import { useModel } from "@/lib/store/hooks";
import { useApp } from "@/lib/store/store";

const VERDICT: Record<TradeEvaluation["verdict"], { label: string; tone: "good" | "bad" | "neutral" | "warn" }> = {
  "strong-accept": { label: "Strong accept", tone: "good" },
  accept: { label: "Accept", tone: "good" },
  marginal: { label: "Marginal", tone: "neutral" },
  decline: { label: "Decline", tone: "warn" },
  "strong-decline": { label: "Strong decline", tone: "bad" },
};

function shapeLabel(give: number, get: number) {
  if (!give && !get) return "Select players";
  return `${give}-for-${get}`;
}

function RosterPicker({
  team,
  selected,
  onToggle,
  model,
  title,
}: {
  team: FantasyTeam;
  selected: string[];
  onToggle: (id: string) => void;
  model: ReturnType<typeof useModel>;
  title: string;
}) {
  const players = team.playerIds
    .map((id) => model.data.players[id])
    .filter((p): p is Player => !!p)
    .sort((a, b) => model.value(b.id).total - model.value(a.id).total);
  return (
    <Card title={title} subtitle={`${team.name} · ${selected.length} selected`} bodyClassName="p-0">
      <div className="max-h-[420px] overflow-auto">
        <table className="stat-table">
          <thead>
            <tr>
              <th>Player</th>
              <th>MIN</th>
              <th>Value</th>
              <th>Top cats</th>
            </tr>
          </thead>
          <tbody>
            {players.map((p) => {
              const on = selected.includes(p.id);
              const v = model.value(p.id);
              const top = Object.entries(v.z)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 3)
                .filter(([, z]) => z > 0.5)
                .map(([c]) => model.cats.find((x) => x.id === c)?.label);
              return (
                <tr key={p.id} className={cn("cursor-pointer", on && "[&>td]:!bg-accent-soft")} onClick={() => onToggle(p.id)}>
                  <td>
                    <div className="flex items-center gap-2">
                      <input type="checkbox" checked={on} readOnly className="accent-[#338ced]" aria-label={`Select ${p.name}`} />
                      <PlayerLink player={p} />
                    </div>
                  </td>
                  <td>{model.line(p.id)?.min.toFixed(1) ?? "—"}</td>
                  <td className="font-medium">{v.total.toFixed(1)}</td>
                  <td className="text-ink-3">{top.join(", ") || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function TradeSimulator() {
  const params = useSearchParams();
  const router = useRouter();
  const globalWindow = useApp((s) => s.window);
  const [win, setWin] = useState<ModelWindow>(globalWindow);
  const model = useModel(win);
  const my = model.myTeam;
  const partners = model.otherTeams;

  const [partnerId, setPartnerId] = useState<string>(() => params.get("partner") ?? partners[0]?.id ?? "");
  const [give, setGive] = useState<string[]>(() => (params.get("give") ?? "").split(",").filter(Boolean));
  const [get, setGet] = useState<string[]>(() => (params.get("get") ?? "").split(",").filter(Boolean));
  const partner = partners.find((t) => t.id === partnerId);

  const validGive = give.filter((id) => my?.playerIds.includes(id));
  const validGet = get.filter((id) => partner?.playerIds.includes(id));

  const ev = useMemo(() => {
    if (!my || !partner || (!validGive.length && !validGet.length)) return undefined;
    return evaluateTrade(model, { myTeamId: my.id, partnerTeamId: partner.id, give: validGive, get: validGet });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, my, partner, validGive.join(), validGet.join()]);

  const toggle = (list: string[], set: (v: string[]) => void) => (id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  if (!my || my.playerIds.length === 0) {
    return (
      <div>
        <PageHeader title="Trade Analyzer" />
        <EmptyState title="Add your roster first" action={<ButtonLink href="/data">Add data</ButtonLink>} />
      </div>
    );
  }
  if (partners.length === 0) {
    return (
      <div>
        <PageHeader title="Trade Analyzer" />
        <EmptyState title="No other teams with rosters" action={<ButtonLink href="/league">Add league teams</ButtonLink>}>
          The trade simulator needs at least one other team&apos;s roster. Import your league from Yahoo or add teams on the League page.
        </EmptyState>
      </div>
    );
  }

  const keys: { k: StatKey; label: string }[] = [
    { k: "pts", label: "PTS" },
    { k: "reb", label: "REB" },
    { k: "ast", label: "AST" },
    { k: "stl", label: "STL" },
    { k: "blk", label: "BLK" },
    { k: "tpm", label: "3PM" },
    { k: "tov", label: "TO" },
    { k: "fgm", label: "FGM" },
    { k: "fga", label: "FGA" },
    { k: "ftm", label: "FTM" },
    { k: "fta", label: "FTA" },
  ];
  const partnerName = partner?.name ?? "Partner";

  const advisorQ = ev
    ? `Is this trade worth accepting? I give ${validGive.map((id) => model.data.players[id]?.name).join(", ") || "nothing"} and get ${validGet.map((id) => model.data.players[id]?.name).join(", ") || "nothing"} from ${partnerName}.`
    : "";

  return (
    <div className="space-y-4">
      <PageHeader
        title="Trade Analyzer"
        description="Select players on both sides. Trades are judged by category impact in your league's format — expected categories won each week against every team — not by total fantasy points."
        actions={
          <>
            <Segmented size="sm" value={win} onChange={setWin} options={WINDOW_OPTIONS} />
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setGive([]);
                setGet([]);
                router.replace("/trade");
              }}
            >
              <RotateCcw size={12} /> Reset
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs text-ink-3">Trade partner</span>
        <Select
          value={partnerId}
          onChange={(e) => {
            setPartnerId(e.target.value);
            setGet([]);
          }}
        >
          {partners.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.manager ? ` (${t.manager})` : ""}
            </option>
          ))}
        </Select>
        <Badge tone="accent">
          <ArrowLeftRight size={10} /> {shapeLabel(validGive.length, validGet.length)}
        </Badge>
        <span className="text-[11px] text-ink-3">Supports 1-for-1, 2-for-1, 2-for-2, 3-for-2 and any custom combination.</span>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <RosterPicker team={my} selected={validGive} onToggle={toggle(give, setGive)} model={model} title="You give" />
        {partner && <RosterPicker team={partner} selected={validGet} onToggle={toggle(get, setGet)} model={model} title="You get" />}
      </div>

      {ev ? (
        <>
          <Card
            title={
              <span className="flex items-center gap-2">
                Verdict <Badge tone={VERDICT[ev.verdict].tone === "neutral" ? "neutral" : VERDICT[ev.verdict].tone}>{VERDICT[ev.verdict].label}</Badge>
              </span>
            }
            subtitle="FantasyIQ estimate from historical per-game production and expected games. Players below waiver replacement level are treated as streamable roster spots."
            action={
              <Link href={`/advisor?q=${encodeURIComponent(advisorQ)}`} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line-strong bg-surface-2 px-2.5 text-xs hover:bg-surface-3">
                <Bot size={12} /> Ask the advisor
              </Link>
            }
          >
            <p className="text-sm text-ink">{ev.summary}</p>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-[13px] text-ink-2">
              {ev.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            {ev.synthetic && <Notice tone="info" className="mt-3">Compared against an average team because other rosters aren&apos;t loaded.</Notice>}
          </Card>

          <div className="grid gap-4 md:grid-cols-4">
            <Card>
              <Stat label="Your expected cats/wk" value={`${ev.me.h2hBefore.toFixed(2)} → ${ev.me.h2hAfter.toFixed(2)}`} sub={signed(ev.me.delta)} tone={ev.me.delta >= 0 ? "good" : "bad"} />
            </Card>
            <Card>
              <Stat label={`${partnerName} cats/wk`} value={`${ev.partner.h2hBefore.toFixed(2)} → ${ev.partner.h2hAfter.toFixed(2)}`} sub={signed(ev.partner.delta)} tone={ev.partner.delta >= 0 ? "good" : "bad"} />
            </Card>
            <Card>
              <Stat label="Projected games (rest of season)" value={`${signed(ev.gamesGained - ev.gamesLost, 0)}`} sub={`+${ev.gamesGained.toFixed(0)} in / −${ev.gamesLost.toFixed(0)} out`} />
            </Card>
            <Card>
              <Stat
                label="Open active slots after"
                value={ev.me.positionsAfter.unfilled.length}
                sub={ev.me.positionsAfter.unfilled.length ? ev.me.positionsAfter.unfilled.join(", ") : "Lineup fully fillable"}
                tone={ev.me.positionsAfter.unfilled.length > ev.me.positionsBefore.unfilled.length ? "bad" : undefined}
              />
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <Card title="Category impact" subtitle="Weekly win odds before → after (grey line shows the shift)" className="lg:col-span-2">
              <CategoryBars
                data={ev.me.categories.map((c) => ({ id: c.cat.id, label: c.cat.label, winProb: c.winProbBefore, after: c.winProbAfter }))}
              />
            </Card>
            <Card title="Category detail" className="lg:col-span-3" bodyClassName="p-0">
              <div className="overflow-x-auto">
                <table className="stat-table">
                  <thead>
                    <tr>
                      <th>Cat</th>
                      <th>Weekly before</th>
                      <th>After</th>
                      <th>Change</th>
                      <th>Rank</th>
                      <th>Win odds</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ev.me.categories.map((c) => {
                      const better = c.cat.higherIsBetter ? c.delta > 0 : c.delta < 0;
                      const tiny = Math.abs(c.delta) < (c.cat.kind === "percentage" ? 0.0005 : 0.05);
                      return (
                        <tr key={c.cat.id}>
                          <td className="font-medium">{c.cat.label}</td>
                          <td>{formatCategory(c.cat, c.before)}</td>
                          <td>{formatCategory(c.cat, c.after)}</td>
                          <td className={tiny ? "text-ink-3" : better ? "text-good" : "text-bad"}>
                            {tiny ? "—" : `${c.delta > 0 ? "+" : ""}${c.cat.kind === "percentage" ? (c.delta * 100).toFixed(1) + " pts" : c.delta.toFixed(1)}`}
                          </td>
                          <td>{c.rankBefore ? `${c.rankBefore} → ${c.rankAfter}` : "—"}</td>
                          <td>
                            {Math.round(c.winProbBefore * 100)}% → {Math.round(c.winProbAfter * 100)}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Statistical production" subtitle="Per-game totals of the players moving (historical averages)" bodyClassName="p-0">
              <div className="overflow-x-auto">
                <table className="stat-table">
                  <thead>
                    <tr>
                      <th>Stat</th>
                      <th>Gained</th>
                      <th>Lost</th>
                      <th>Net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {keys.map(({ k, label }) => {
                      const g = ev.gained[k] ?? 0;
                      const l = ev.lost[k] ?? 0;
                      const net = g - l;
                      const good = k === "tov" ? net < 0 : net > 0;
                      return (
                        <tr key={k}>
                          <td className="font-medium">{label}</td>
                          <td>{g.toFixed(1)}</td>
                          <td>{l.toFixed(1)}</td>
                          <td className={Math.abs(net) < 0.05 ? "text-ink-3" : good ? "text-good" : "text-bad"}>{signed(net, 1)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
            <Card title="Positional impact & roster balance" subtitle="Healthy players eligible at each position">
              <table className="stat-table">
                <thead>
                  <tr>
                    <th>Position</th>
                    <th>Before</th>
                    <th>After</th>
                  </tr>
                </thead>
                <tbody>
                  {POSITIONS.map((pos) => {
                    const b = ev.me.positionsBefore.depth[pos];
                    const a = ev.me.positionsAfter.depth[pos];
                    return (
                      <tr key={pos}>
                        <td className="font-medium">{pos}</td>
                        <td>{b}</td>
                        <td className={a < b ? (a <= 1 ? "text-bad" : "text-warn") : a > b ? "text-good" : undefined}>{a}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="mt-3 space-y-1 text-xs text-ink-3">
                <div>Unfillable active slots: before {ev.me.positionsBefore.unfilled.join(", ") || "none"} · after {ev.me.positionsAfter.unfilled.join(", ") || "none"}</div>
                {ev.me.rosterNote && <div>{ev.me.rosterNote}</div>}
                {ev.partner.rosterNote && <div>{partnerName}: {ev.partner.rosterNote}</div>}
              </div>
            </Card>
          </div>

          <Card title={`From ${partnerName}'s side`} subtitle="Estimated from their roster composition only — FantasyIQ doesn't know their preferences">
            <div className="flex flex-wrap gap-1.5">
              {ev.partner.categories
                .filter((c) => Math.abs(c.winProbAfter - c.winProbBefore) >= 0.03)
                .map((c) => (
                  <Badge key={c.cat.id} tone={c.winProbAfter > c.winProbBefore ? "good" : "bad"}>
                    {c.cat.label} {signed((c.winProbAfter - c.winProbBefore) * 100, 0)}%
                  </Badge>
                ))}
            </div>
          </Card>
        </>
      ) : (
        <EmptyState title="Pick players to simulate a trade">Select at least one player on either side. Results update instantly.</EmptyState>
      )}
    </div>
  );
}
