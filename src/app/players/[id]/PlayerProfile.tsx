"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import { Avatar } from "@/components/player/PlayerLink";
import { PlayerForm } from "@/components/player/PlayerForm";
import { catCell } from "@/components/player/StatTable";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  InjuryBadge,
  Modal,
  Notice,
  Segmented,
  Select,
  SourceBadge,
  ZChip,
} from "@/components/ui";
import { addDays, availabilityRate, gamesForTeam, hasScheduleCoverage } from "@/lib/analytics/schedule";
import { minutesTrend } from "@/lib/analytics/stats";
import { blendedLine, playerZ } from "@/lib/analytics/valuation";
import { NBA_TEAMS } from "@/lib/domain/defaults";
import type { GameLogEntry, StatWindow } from "@/lib/domain/types";
import { STAT_WINDOWS, WINDOW_LABEL } from "@/lib/domain/types";
import { useModel, useToday } from "@/lib/store/hooks";
import { useApp } from "@/lib/store/store";

type TrendKey = "pts" | "reb" | "ast" | "stl" | "blk" | "tpm" | "min" | "tov";
const TREND_OPTIONS: { value: TrendKey; label: string }[] = [
  { value: "pts", label: "PTS" },
  { value: "reb", label: "REB" },
  { value: "ast", label: "AST" },
  { value: "stl", label: "STL" },
  { value: "blk", label: "BLK" },
  { value: "tpm", label: "3PM" },
  { value: "min", label: "MIN" },
];

function TrendChart({ log, stat }: { log: GameLogEntry[]; stat: TrendKey }) {
  const data = useMemo(() => {
    const chron = [...log].filter((g) => g.min > 0).reverse().slice(-30);
    return chron.map((g, i) => {
      const win = chron.slice(Math.max(0, i - 4), i + 1);
      const avg = win.reduce((s, x) => s + x[stat], 0) / win.length;
      return { date: g.date.slice(5), value: g[stat], avg: Math.round(avg * 10) / 10, opp: `${g.home ? "vs" : "@"} ${g.opponent}` };
    });
  }, [log, stat]);
  return (
    <div className="h-56" role="img" aria-label={`${stat} per game over the last ${data.length} games with a 5-game rolling average`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
          <CartesianGrid stroke="#26262b" vertical={false} />
          <XAxis dataKey="date" tick={{ fill: "#71717a", fontSize: 10 }} axisLine={{ stroke: "#34343a" }} tickLine={false} interval="preserveStartEnd" />
          <YAxis tick={{ fill: "#71717a", fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
          <Tooltip
            contentStyle={{ background: "#17171a", border: "1px solid #34343a", borderRadius: 8, fontSize: 12 }}
            labelStyle={{ color: "#a1a1aa" }}
            formatter={(v, name) => [v as number, name === "avg" ? "5-game avg" : "Game"]}
            labelFormatter={(l, p) => `${l} ${(p?.[0]?.payload as { opp?: string } | undefined)?.opp ?? ""}`}
            cursor={{ stroke: "#52525b" }}
          />
          <Line type="linear" dataKey="value" stroke="#71717a" strokeWidth={1} dot={{ r: 2.5, fill: "#a1a1aa", stroke: "#111113", strokeWidth: 1 }} isAnimationActive={false} name="value" />
          <Line type="monotone" dataKey="avg" stroke="#338ced" strokeWidth={2} dot={false} isAnimationActive={false} name="avg" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PlayerProfile() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const router = useRouter();
  const model = useModel();
  const today = useToday();
  const player = model.data.players[id];
  const teams = model.data.teams;
  const updatePlayer = useApp((s) => s.updatePlayer);
  const removePlayer = useApp((s) => s.removePlayer);
  const assignPlayer = useApp((s) => s.assignPlayer);
  const [editing, setEditing] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [trend, setTrend] = useState<TrendKey>("pts");

  if (!player) {
    return (
      <EmptyState title="Player not found" action={<Link href="/players" className="text-accent underline">Back to players</Link>}>
        This player isn&apos;t in your data. They may have been removed or the link is from another browser.
      </EmptyState>
    );
  }

  const owner = teams.find((t) => t.playerIds.includes(player.id));
  const v = model.value(player.id);
  const seasonZ = playerZ(player.stats.season, model.cats, model.base);
  const mt = minutesTrend(player);
  const schedKnown = hasScheduleCoverage(model.data.schedule, today, addDays(today, 13));
  const upcoming = schedKnown ? gamesForTeam(model.data.schedule, player.nbaTeam, today, addDays(today, 13)) : [];
  const next7 = upcoming.filter((g) => g.date <= addDays(today, 6)).length;
  const blend = blendedLine(player);
  const rate = availabilityRate(player, model.teamGames);
  const strengths = Object.entries(v.z).filter(([, z]) => z >= 0.75).sort((a, b) => b[1] - a[1]);
  const liabilities = Object.entries(v.z).filter(([, z]) => z <= -0.75).sort((a, b) => a[1] - b[1]);
  const label = (cid: string) => model.cats.find((c) => c.id === cid)?.label ?? cid;
  const windows = STAT_WINDOWS.filter((w) => player.stats[w]);

  return (
    <div className="space-y-4">
      <Link href="/players" className="inline-flex items-center gap-1 text-xs text-ink-3 hover:text-ink">
        <ArrowLeft size={12} /> Players
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <Avatar name={player.name} size={52} />
          <div>
            <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
              {player.name} <InjuryBadge injury={player.injury} showHealthy />
            </h1>
            <div className="mt-0.5 text-[13px] text-ink-3">
              {NBA_TEAMS[player.nbaTeam] ?? player.nbaTeam} · {player.positions.join("/")} · {owner ? owner.name : "Free agent"}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <SourceBadge source={player.statsSource} />
              {player.statsUpdatedAt && <span className="text-[11px] text-ink-3">updated {player.statsUpdatedAt}</span>}
              {player.percentOwned !== undefined && <Badge>{player.percentOwned}% rostered</Badge>}
              {player.usage !== undefined && <Badge>USG {player.usage.toFixed(1)}%</Badge>}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={owner?.id ?? ""} onChange={(e) => assignPlayer(player.id, e.target.value || null)} aria-label="Fantasy team">
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
            <option value="">Free agent</option>
          </Select>
          {owner && !owner.isMine && model.myTeam && (
            <Link href={`/trade?partner=${owner.id}&get=${player.id}`} className="inline-flex h-8 items-center rounded-md border border-line-strong bg-surface-2 px-3 text-[13px] hover:bg-surface-3">
              Trade for
            </Link>
          )}
          <Button onClick={() => setEditing(true)}>
            <Pencil size={13} /> Edit
          </Button>
          {confirmDel ? (
            <>
              <Button variant="danger" onClick={() => { removePlayer(player.id); router.push("/players"); }}>
                Delete player
              </Button>
              <Button variant="ghost" onClick={() => setConfirmDel(false)}>
                Cancel
              </Button>
            </>
          ) : (
            <Button variant="ghost" onClick={() => setConfirmDel(true)} aria-label="Delete">
              <Trash2 size={13} />
            </Button>
          )}
        </div>
      </div>

      {player.statsSource === "sample" && <Notice tone="sample">Fictional sample player — these numbers are generated, not real NBA statistics.</Notice>}
      {player.injury?.note && player.injury.status !== "healthy" && (
        <Notice tone="warn">
          {player.injury.note}
          {player.injury.updatedAt && ` · reported ${player.injury.updatedAt}`}
          {player.injury.source && ` · source: ${player.injury.source}`}
        </Notice>
      )}

      <Card title="Actual statistics" subtitle="Historical per-game averages by window. No projections in this table." bodyClassName="p-0">
        {windows.length ? (
          <div className="overflow-x-auto">
            <table className="stat-table">
              <thead>
                <tr>
                  <th>Window</th>
                  <th>GP</th>
                  <th>MIN</th>
                  {model.cats.map((c) => (
                    <th key={c.id}>{c.label}</th>
                  ))}
                  <th>FGM/A</th>
                  <th>FTM/A</th>
                </tr>
              </thead>
              <tbody>
                {windows.map((w: StatWindow) => {
                  const l = player.stats[w]!;
                  return (
                    <tr key={w}>
                      <td className="font-medium">{WINDOW_LABEL[w]}</td>
                      <td>{l.gp}</td>
                      <td>{l.min.toFixed(1)}</td>
                      {model.cats.map((c) => (
                        <td key={c.id}>{catCell(c, l)}</td>
                      ))}
                      <td className="text-ink-3">
                        {l.fgm.toFixed(1)}/{l.fga.toFixed(1)}
                      </td>
                      <td className="text-ink-3">
                        {l.ftm.toFixed(1)}/{l.fta.toFixed(1)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-4">
            <EmptyState title="No statistics" action={<Button onClick={() => setEditing(true)}>Enter stats</Button>}>
              Import a CSV, connect the stats provider, or enter averages manually.
            </EmptyState>
          </div>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Fantasy category profile" subtitle={`Z-scores vs player pool · ${model.window === "blend" ? "blended" : WINDOW_LABEL[model.window as StatWindow]} window`}>
          <div className="grid grid-cols-3 gap-2">
            {model.cats.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-md bg-surface-2 px-2 py-1.5 text-xs">
                <span className="text-ink-2">{c.label}</span>
                <ZChip z={v.z[c.id] ?? 0} />
              </div>
            ))}
          </div>
          <div className="mt-3 space-y-1 text-xs text-ink-3">
            <div>
              Total value <span className="font-medium text-ink">{v.total.toFixed(1)}</span> · season{" "}
              {Object.values(seasonZ).reduce((a, b) => a + b, 0).toFixed(1)}
            </div>
            {strengths.length > 0 && <div>Strengths: {strengths.map(([c]) => label(c)).join(", ")}</div>}
            {liabilities.length > 0 && <div>Liabilities: {liabilities.map(([c]) => label(c)).join(", ")}</div>}
            {mt !== undefined && (
              <div>
                Minutes trend (L14 vs season):{" "}
                <span className={mt >= 0 ? "text-good" : "text-bad"}>
                  {mt >= 0 ? "+" : ""}
                  {mt.toFixed(1)}
                </span>
              </div>
            )}
          </div>
        </Card>

        <Card
          title="Recent performance trend"
          subtitle="Per game (grey) and 5-game rolling average (blue), last 30 games"
          className="lg:col-span-2"
          action={<Segmented size="sm" value={trend} onChange={setTrend} options={TREND_OPTIONS} />}
        >
          {(player.gameLog?.length ?? 0) >= 2 ? (
            <TrendChart log={player.gameLog!} stat={trend} />
          ) : (
            <EmptyState title="No game log">Trends need game-by-game data from the stats provider or a game-log CSV.</EmptyState>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Upcoming schedule" subtitle="Next 14 days">
          {schedKnown ? (
            upcoming.length ? (
              <ul className="space-y-1.5 text-xs">
                {upcoming.map((g) => (
                  <li key={g.id} className="flex justify-between">
                    <span className="tabular text-ink-3">{g.date}</span>
                    <span>
                      {g.home === player.nbaTeam ? "vs" : "@"} {g.home === player.nbaTeam ? g.away : g.home}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No games in the next 14 days" />
            )
          ) : (
            <EmptyState title="No schedule data">Connect the stats provider or import a schedule CSV.</EmptyState>
          )}
        </Card>

        <Card
          title={
            <span className="flex items-center gap-2">
              Next 7 days <Badge tone="accent">Projection · estimate</Badge>
            </span>
          }
          subtitle="FantasyIQ estimate = blended per-game line × expected games. Not actual results."
          className="lg:col-span-2"
        >
          {blend ? (
            <div>
              <div className="mb-2 text-xs text-ink-3">
                Expected games: {schedKnown ? `${(next7 * rate).toFixed(1)} (${next7} scheduled × ${Math.round(rate * 100)}% availability)` : `${(3.5 * rate).toFixed(1)} (league-average estimate — no schedule)`}
              </div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9">
                {model.cats.map((c) => {
                  const games = (schedKnown ? next7 : 3.5) * rate;
                  let text: string;
                  if (c.kind === "percentage") text = catCell(c, blend);
                  else text = (((blend[c.stat as keyof typeof blend] as number) ?? 0) * games).toFixed(1);
                  return (
                    <div key={c.id} className="rounded-md border border-dashed border-line-strong px-2 py-1.5 text-center">
                      <div className="text-[10px] uppercase text-ink-3">{c.label}</div>
                      <div className="text-sm font-medium tabular">{text}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <EmptyState title="No stats to project from" />
          )}
        </Card>
      </div>

      <Card title="Game log" subtitle={player.gameLog?.length ? `${player.gameLog.length} games · actual results` : undefined} bodyClassName="p-0">
        {player.gameLog?.length ? (
          <div className="max-h-[480px] overflow-auto">
            <table className="stat-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Opp</th>
                  <th>MIN</th>
                  <th>PTS</th>
                  <th>REB</th>
                  <th>AST</th>
                  <th>STL</th>
                  <th>BLK</th>
                  <th>3PM</th>
                  <th>TO</th>
                  <th>FG</th>
                  <th>FT</th>
                </tr>
              </thead>
              <tbody>
                {player.gameLog.map((g) => (
                  <tr key={g.date + g.opponent}>
                    <td>{g.date}</td>
                    <td className="text-ink-3">
                      {g.home ? "vs" : "@"} {g.opponent}
                    </td>
                    <td>{g.min}</td>
                    <td className="font-medium">{g.pts}</td>
                    <td>{g.reb}</td>
                    <td>{g.ast}</td>
                    <td>{g.stl}</td>
                    <td>{g.blk}</td>
                    <td>{g.tpm}</td>
                    <td>{g.tov}</td>
                    <td className="text-ink-3">
                      {g.fgm}-{g.fga}
                    </td>
                    <td className="text-ink-3">
                      {g.ftm}-{g.fta}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-4">
            <EmptyState title="No game log available" />
          </div>
        )}
      </Card>

      <Modal open={editing} onClose={() => setEditing(false)} title={`Edit ${player.name}`} wide>
        <PlayerForm
          initial={player}
          onSubmit={(val) => {
            const statsChanged = JSON.stringify(val.stats) !== JSON.stringify(player.stats);
            updatePlayer(player.id, {
              name: val.name,
              nbaTeam: val.nbaTeam,
              positions: val.positions,
              injury: { status: val.injuryStatus, note: val.injuryNote || undefined, updatedAt: today, source: "manual" },
              stats: val.stats,
              ...(statsChanged ? { statsSource: "manual" as const, statsUpdatedAt: today } : {}),
            });
            setEditing(false);
          }}
        />
      </Modal>
    </div>
  );
}
