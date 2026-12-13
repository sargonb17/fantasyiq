"use client";

import { useMemo, useState } from "react";
import { Flag, RotateCcw, Target } from "lucide-react";
import { CategoryBars } from "@/components/charts/CategoryBars";
import { PlayerLink } from "@/components/player/PlayerLink";
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Input,
  Label,
  Modal,
  Notice,
  PageHeader,
  Select,
  SourceBadge,
  Stat,
  cn,
  signed,
} from "@/components/ui";
import { projectMatchup, type CategoryOutlook } from "@/lib/analytics/matchup";
import { weekBounds } from "@/lib/analytics/schedule";
import { formatCategory, isUnavailable } from "@/lib/analytics/stats";
import { rankFreeAgents, streamingTargets } from "@/lib/analytics/waivers";
import type { Matchup, StatKey } from "@/lib/domain/types";
import { useApp } from "@/lib/store/store";
import { useModel, useToday } from "@/lib/store/hooks";

const STANCE: Record<CategoryOutlook["stance"], { label: string; tone: "good" | "bad" | "warn" | "neutral" }> = {
  locked: { label: "Locked", tone: "good" },
  "lean-win": { label: "Lean win", tone: "good" },
  swing: { label: "Swing", tone: "warn" },
  "lean-loss": { label: "Lean loss", tone: "bad" },
  concede: { label: "Concede", tone: "bad" },
};

const STAT_LABEL: Partial<Record<StatKey, string>> = {
  fgm: "FGM",
  fga: "FGA",
  ftm: "FTM",
  fta: "FTA",
  tpm: "3PM",
  tpa: "3PA",
  pts: "PTS",
  reb: "REB",
  oreb: "OREB",
  dreb: "DREB",
  ast: "AST",
  stl: "STL",
  blk: "BLK",
  tov: "TO",
  pf: "PF",
};

function SetupMatchup({ onDone }: { onDone?: () => void }) {
  const model = useModel();
  const today = useToday();
  const setMatchup = useApp((s) => s.setMatchup);
  const existing = useApp((s) => s.matchup);
  const wb = weekBounds(today);
  const others = model.otherTeams;
  const [opp, setOpp] = useState(existing?.opponent.teamId ?? others[0]?.id ?? "");
  const [week, setWeek] = useState(String(existing?.week ?? 1));
  const [start, setStart] = useState(existing?.weekStart ?? wb.start);
  const [end, setEnd] = useState(existing?.weekEnd ?? wb.end);

  if (!model.myTeam) {
    return (
      <EmptyState title="No team marked as yours" action={<ButtonLink href="/league">Open league</ButtonLink>}>
        Mark one team as yours on the League page first.
      </EmptyState>
    );
  }
  if (!others.length) {
    return (
      <EmptyState title="No opponents yet" action={<ButtonLink href="/league">Add teams</ButtonLink>}>
        Add at least one other team (with its roster) to simulate a matchup.
      </EmptyState>
    );
  }
  const valid = opp && start && end && start <= end;
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <div className="sm:col-span-2">
        <Label>Opponent</Label>
        <Select value={opp} onChange={(e) => setOpp(e.target.value)} className="w-full">
          {others.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.manager ? ` (${t.manager})` : ""}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <Label>Week #</Label>
        <Input type="number" min={1} value={week} onChange={(e) => setWeek(e.target.value)} className="w-full" />
      </div>
      <div />
      <div>
        <Label>Week start</Label>
        <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="w-full" />
      </div>
      <div>
        <Label>Week end</Label>
        <Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="w-full" />
      </div>
      <div className="flex items-end sm:col-span-2">
        <Button
          variant="primary"
          disabled={!valid}
          onClick={() => {
            const keepTotals = existing && existing.opponent.teamId === opp && existing.weekStart === start;
            const m: Matchup = {
              week: Math.max(1, Number(week) || 1),
              weekStart: start,
              weekEnd: end,
              me: keepTotals ? existing.me : { teamId: model.myTeam!.id, totals: {}, gamesPlayed: 0 },
              opponent: keepTotals ? existing.opponent : { teamId: opp, totals: {}, gamesPlayed: 0 },
              source: "manual",
              updatedAt: new Date().toISOString(),
            };
            setMatchup(m);
            onDone?.();
          }}
        >
          Save matchup
        </Button>
      </div>
      <p className="text-xs text-ink-3 sm:col-span-4">
        Totals start at zero. If the week is already underway, enter the current scoreboard totals afterward with &ldquo;Edit current totals&rdquo;. Importing from Yahoo fills this in automatically.
      </p>
    </div>
  );
}

function TotalsEditor({ matchup, keys, onClose }: { matchup: Matchup; keys: StatKey[]; onClose: () => void }) {
  const setMatchup = useApp((s) => s.setMatchup);
  const [me, setMe] = useState<Record<string, string>>(() => Object.fromEntries(keys.map((k) => [k, String(matchup.me.totals[k] ?? "")])));
  const [opp, setOpp] = useState<Record<string, string>>(() => Object.fromEntries(keys.map((k) => [k, String(matchup.opponent.totals[k] ?? "")])));
  const [gpMe, setGpMe] = useState(String(matchup.me.gamesPlayed || ""));
  const [gpOpp, setGpOpp] = useState(String(matchup.opponent.gamesPlayed || ""));
  const num = (s: string) => (s.trim() === "" ? undefined : Number(s));
  const parse = (r: Record<string, string>) => {
    const out: Partial<Record<StatKey, number>> = {};
    for (const k of keys) {
      const v = num(r[k]);
      if (v !== undefined && Number.isFinite(v) && v >= 0) out[k] = v;
    }
    return out;
  };
  const bad = (r: Record<string, string>) =>
    (num(r.fgm) ?? 0) > (num(r.fga) ?? Infinity) || (num(r.ftm) ?? 0) > (num(r.fta) ?? Infinity) || keys.some((k) => (num(r[k]) ?? 0) < 0);
  const invalid = bad(me) || bad(opp);
  return (
    <div>
      <p className="mb-3 text-xs text-ink-3">
        Enter raw weekly totals from your league scoreboard (makes and attempts for percentage categories). Leave a cell empty for zero.
      </p>
      <div className="overflow-x-auto">
        <table className="stat-table w-full">
          <thead>
            <tr>
              <th className="text-left">Stat</th>
              <th>Me</th>
              <th>Opponent</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="text-left text-ink-2">Games played</td>
              <td>
                <Input type="number" min={0} value={gpMe} onChange={(e) => setGpMe(e.target.value)} className="h-7 w-24 text-right" />
              </td>
              <td>
                <Input type="number" min={0} value={gpOpp} onChange={(e) => setGpOpp(e.target.value)} className="h-7 w-24 text-right" />
              </td>
            </tr>
            {keys.map((k) => (
              <tr key={k}>
                <td className="text-left text-ink-2">{STAT_LABEL[k] ?? k.toUpperCase()}</td>
                <td>
                  <Input type="number" min={0} step="any" value={me[k]} onChange={(e) => setMe({ ...me, [k]: e.target.value })} className="h-7 w-24 text-right" aria-label={`My ${k}`} />
                </td>
                <td>
                  <Input type="number" min={0} step="any" value={opp[k]} onChange={(e) => setOpp({ ...opp, [k]: e.target.value })} className="h-7 w-24 text-right" aria-label={`Opponent ${k}`} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {invalid && <Notice tone="bad" className="mt-3">Makes can&apos;t exceed attempts, and values can&apos;t be negative.</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          disabled={invalid}
          onClick={() => {
            setMatchup({
              ...matchup,
              me: { ...matchup.me, totals: parse(me), gamesPlayed: Math.max(0, Number(gpMe) || 0) },
              opponent: { ...matchup.opponent, totals: parse(opp), gamesPlayed: Math.max(0, Number(gpOpp) || 0) },
              source: matchup.source === "yahoo" ? "manual" : matchup.source,
              updatedAt: new Date().toISOString(),
            });
            onClose();
          }}
        >
          Save totals
        </Button>
      </div>
    </div>
  );
}

function RosterToggles({
  title,
  ids,
  off,
  onToggle,
  games,
  overrides,
  onOverride,
}: {
  title: string;
  ids: string[];
  off: string[];
  onToggle: (id: string) => void;
  games: Record<string, number>;
  overrides: Record<string, number>;
  onOverride: (id: string, v: number | undefined) => void;
}) {
  const model = useModel();
  return (
    <Card title={title} subtitle="Toggle players in or out; edit projected games remaining" bodyClassName="p-0">
      <table className="stat-table w-full">
        <thead>
          <tr>
            <th className="text-left">Player</th>
            <th>In</th>
            <th title="Projected games remaining this week">Games left</th>
          </tr>
        </thead>
        <tbody>
          {ids.map((id) => {
            const p = model.player(id);
            if (!p) return null;
            const active = !off.includes(id);
            const g = overrides[id] ?? games[id];
            return (
              <tr key={id} className={cn(!active && "opacity-50")}>
                <td className="text-left">
                  <PlayerLink player={p} />
                </td>
                <td>
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => onToggle(id)}
                    className="h-3.5 w-3.5 accent-[#338ced]"
                    aria-label={`${active ? "Bench" : "Activate"} ${p.name}`}
                  />
                </td>
                <td>
                  <input
                    type="number"
                    min={0}
                    max={7}
                    step={1}
                    value={g === undefined ? "" : Number(g.toFixed(1))}
                    onChange={(e) => onOverride(id, e.target.value === "" ? undefined : Math.max(0, Math.min(7, Number(e.target.value))))}
                    className={cn(
                      "h-6 w-14 rounded border bg-surface-2 px-1 text-right text-xs tabular",
                      overrides[id] !== undefined ? "border-accent text-ink" : "border-line text-ink-2",
                    )}
                    aria-label={`Games remaining for ${p.name}`}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

export default function MatchupPage() {
  const model = useModel();
  const today = useToday();
  const matchup = useApp((s) => s.matchup);
  const schedule = model.data.schedule;
  const [setupOpen, setSetupOpen] = useState(false);
  const [totalsOpen, setTotalsOpen] = useState(false);
  const [benched, setBenched] = useState<string[]>([]);
  const [oppBenched, setOppBenched] = useState<string[]>([]);
  const [added, setAdded] = useState<string[]>([]);
  const [overrides, setOverrides] = useState<Record<string, number>>({});
  const [pick, setPick] = useState("");

  const valid = matchup && model.data.teams.some((t) => t.id === matchup.me.teamId) && model.data.teams.some((t) => t.id === matchup.opponent.teamId);
  const opts = { from: today };
  const base = useMemo(() => (valid ? projectMatchup(model, matchup!, schedule, opts) : undefined), [model, matchup, schedule, today, valid]); // eslint-disable-line react-hooks/exhaustive-deps
  const simActive = benched.length + oppBenched.length + added.length + Object.keys(overrides).length > 0;
  const sim = useMemo(
    () =>
      valid && simActive
        ? projectMatchup(model, matchup!, schedule, { from: today, benched, oppBenched, added, gamesOverride: overrides })
        : undefined,
    [model, matchup, schedule, today, valid, simActive, benched, oppBenched, added, overrides],
  );
  const remainingDays = matchup ? Math.max(0, (Date.parse(matchup.weekEnd) - Date.parse(today > matchup.weekStart ? today : matchup.weekStart)) / 86_400_000 + 1) : 0;
  const streamers = useMemo(() => {
    if (!valid) return [];
    const c = rankFreeAgents(model, schedule, { today, horizonDays: Math.max(1, Math.round(remainingDays)), impactTopN: 0 });
    return streamingTargets(c, 1).slice(0, 25);
  }, [model, schedule, today, valid, remainingDays]);

  if (!model.data.teams.some((t) => t.playerIds.length)) {
    return (
      <>
        <PageHeader title="Matchup simulator" />
        <EmptyState title="No rosters yet" action={<ButtonLink href="/data">Import data</ButtonLink>}>
          Import your league or add rosters to simulate a weekly matchup.
        </EmptyState>
      </>
    );
  }

  if (!valid || !base) {
    return (
      <>
        <PageHeader title="Matchup simulator" description="Project this week's head-to-head categories and test lineup and streaming moves." />
        <Card title="Set up this week's matchup" subtitle="Yahoo import fills this automatically. Otherwise pick your opponent and dates.">
          <SetupMatchup />
        </Card>
      </>
    );
  }

  const m = matchup!;
  const myTeam = model.data.teams.find((t) => t.id === m.me.teamId)!;
  const oppTeam = model.data.teams.find((t) => t.id === m.opponent.teamId)!;
  const view = sim ?? base;
  const gamesMine = Object.fromEntries(view.me.perPlayer.map((p) => [p.playerId, p.games]));
  const gamesOpp = Object.fromEntries(view.opp.perPlayer.map((p) => [p.playerId, p.games]));
  const toggle = (list: string[], set: (v: string[]) => void) => (id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const setOverride = (id: string, v: number | undefined) => {
    const next = { ...overrides };
    if (v === undefined || Number.isNaN(v)) delete next[id];
    else next[id] = v;
    setOverrides(next);
  };
  const noTotals = Object.keys(m.me.totals).length === 0 && Object.keys(m.opponent.totals).length === 0;
  const started = today > m.weekStart;
  const ended = today > m.weekEnd;
  const delta = sim ? sim.expectedWins - base.expectedWins : 0;
  const catCount = model.cats.length;

  return (
    <>
      <PageHeader
        title="Matchup simulator"
        description={
          <>
            Week {m.week} · {m.weekStart} → {m.weekEnd} · {myTeam.name} vs {oppTeam.name} <SourceBadge source={m.source} />
          </>
        }
        actions={
          <>
            <Button onClick={() => setTotalsOpen(true)}>Edit current totals</Button>
            <Button variant="ghost" onClick={() => setSetupOpen(true)}>
              Change matchup
            </Button>
          </>
        }
      />

      <div className="space-y-4">
        {noTotals && started && (
          <Notice tone="warn">
            The week has started but no current totals are entered, so projections assume a 0–0 start. Enter the scoreboard totals for an accurate picture.
          </Notice>
        )}
        {ended && <Notice tone="info">This matchup week has ended. Set up the next week with &ldquo;Change matchup&rdquo;.</Notice>}
        {view.scheduleBasis === "estimate" && (
          <Notice tone="info">
            No NBA schedule loaded for the rest of this week, so games remaining are estimated at 3.5 per team per week. Sync the schedule on the Data page or override games per player below.
          </Notice>
        )}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <Card
            title="Projected outcome"
            subtitle="Actual totals so far plus per-game averages × projected games. Projections are estimates."
            action={
              simActive ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setBenched([]);
                    setOppBenched([]);
                    setAdded([]);
                    setOverrides({});
                  }}
                >
                  <RotateCcw size={12} /> Reset moves
                </Button>
              ) : undefined
            }
          >
            <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat
                label="Expected cats won"
                value={
                  <span className="tabular">
                    {view.expectedWins.toFixed(1)}
                    <span className="text-sm text-ink-3"> / {catCount}</span>
                  </span>
                }
                sub={sim ? <span className={cn(delta > 0.05 ? "text-good" : delta < -0.05 ? "text-bad" : "")}>{signed(delta, 2)} vs current lineup</span> : "current lineup"}
              />
              <Stat label="My games" value={<span className="tabular">{view.me.gamesPlayed} + {view.me.gamesRemaining.toFixed(1)}</span>} sub="played + projected" />
              <Stat label="Opp games" value={<span className="tabular">{view.opp.gamesPlayed} + {view.opp.gamesRemaining.toFixed(1)}</span>} sub="played + projected" />
              <Stat
                label="Games edge"
                value={<span className="tabular">{signed(view.me.gamesRemaining - view.opp.gamesRemaining, 1)}</span>}
                tone={view.me.gamesRemaining - view.opp.gamesRemaining >= 0 ? "good" : "bad"}
                sub="remaining"
              />
            </div>
            <CategoryBars
              showRank={false}
              data={base.categories.map((c, i) => ({
                id: c.cat.id,
                label: c.cat.label,
                winProb: c.winProb,
                after: sim ? sim.categories[i].winProb : undefined,
                detail: `${formatCategory(c.cat, (sim ?? base).categories[i].mineProjected)} vs ${formatCategory(c.cat, (sim ?? base).categories[i].oppProjected)} projected`,
              }))}
            />
          </Card>

          <div className="space-y-4">
            <Card title="Game plan" bodyClassName="space-y-3 text-xs">
              <div>
                <div className="mb-1.5 flex items-center gap-1.5 font-medium text-ink">
                  <Target size={13} className="text-accent" /> Target
                </div>
                {view.target.length ? (
                  <div className="flex flex-wrap gap-1">
                    {view.target.map((c) => (
                      <Badge key={c.id} tone="warn">
                        {c.label}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-ink-3">No close categories. The outcome looks mostly settled.</p>
                )}
                <p className="mt-1 text-ink-3">Swing and lean-loss categories where streaming or lineup moves can still change the result.</p>
              </div>
              <div>
                <div className="mb-1.5 flex items-center gap-1.5 font-medium text-ink">
                  <Flag size={13} className="text-ink-3" /> Consider conceding
                </div>
                {view.concede.length ? (
                  <div className="flex flex-wrap gap-1">
                    {view.concede.map((c) => (
                      <Badge key={c.id} tone="bad">
                        {c.label}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-ink-3">Nothing looks out of reach.</p>
                )}
                <p className="mt-1 text-ink-3">Under 12% win odds. Don&apos;t spend moves chasing these.</p>
              </div>
            </Card>

            <Card title="Add a streamer" subtitle="Free agents with games left this week, ranked by fit">
              {streamers.length ? (
                <div className="flex gap-2">
                  <Select value={pick} onChange={(e) => setPick(e.target.value)} className="min-w-0 flex-1">
                    <option value="">Choose a free agent…</option>
                    {streamers
                      .filter((c) => !added.includes(c.player.id))
                      .map((c) => (
                        <option key={c.player.id} value={c.player.id}>
                          {c.player.name} · {c.player.nbaTeam} · {c.upcomingGames?.toFixed(0) ?? "?"} G
                        </option>
                      ))}
                  </Select>
                  <Button
                    disabled={!pick}
                    onClick={() => {
                      setAdded([...added, pick]);
                      setPick("");
                    }}
                  >
                    Add
                  </Button>
                </div>
              ) : (
                <p className="text-xs text-ink-3">No free agents with games remaining in the data.</p>
              )}
              {added.length > 0 && (
                <ul className="mt-3 space-y-1.5 text-xs">
                  {added.map((id) => {
                    const p = model.player(id);
                    return (
                      <li key={id} className="flex items-center justify-between">
                        {p ? <PlayerLink player={p} /> : id}
                        <span className="flex items-center gap-2">
                          <span className="tabular text-ink-3">{(gamesMine[id] ?? 0).toFixed(1)} G</span>
                          <Button size="sm" variant="ghost" onClick={() => setAdded(added.filter((x) => x !== id))}>
                            Remove
                          </Button>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="mt-2 text-[11px] text-ink-3">Remember to bench or drop someone to make room. Check your league&apos;s weekly add limit.</p>
            </Card>
          </div>
        </div>

        <Card title="Category detail" bodyClassName="overflow-x-auto p-0">
          <table className="stat-table w-full">
            <thead>
              <tr>
                <th className="text-left">Cat</th>
                <th>Me now</th>
                <th>Opp now</th>
                <th>Me proj.</th>
                <th>Opp proj.</th>
                <th>Win odds</th>
                {sim && <th>Simulated</th>}
                <th className="text-left">Stance</th>
              </tr>
            </thead>
            <tbody>
              {base.categories.map((c, i) => {
                const v = sim ? sim.categories[i] : c;
                const s = STANCE[v.stance];
                return (
                  <tr key={c.cat.id}>
                    <td className="text-left font-medium">{c.cat.label}</td>
                    <td>{formatCategory(c.cat, c.mineCurrent)}</td>
                    <td>{formatCategory(c.cat, c.oppCurrent)}</td>
                    <td className="text-[#8bb9ea]">{formatCategory(c.cat, v.mineProjected)}</td>
                    <td className="text-[#f0a37c]">{formatCategory(c.cat, v.oppProjected)}</td>
                    <td>{Math.round(c.winProb * 100)}%</td>
                    {sim && (
                      <td className={cn(v.winProb - c.winProb > 0.02 ? "text-good" : v.winProb - c.winProb < -0.02 ? "text-bad" : "text-ink-3")}>
                        {Math.round(v.winProb * 100)}%
                      </td>
                    )}
                    <td className="text-left">
                      <Badge tone={s.tone}>{s.label}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="px-4 py-2 text-[11px] text-ink-3">
            &ldquo;Now&rdquo; columns are actual totals ({m.source}). Projected columns are estimates. Percentages are computed from total makes and attempts.
          </p>
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          <RosterToggles
            title={`${myTeam.name} (me)`}
            ids={myTeam.playerIds}
            off={benched}
            onToggle={toggle(benched, setBenched)}
            games={gamesMine}
            overrides={overrides}
            onOverride={setOverride}
          />
          <RosterToggles
            title={oppTeam.name}
            ids={oppTeam.playerIds}
            off={oppBenched}
            onToggle={toggle(oppBenched, setOppBenched)}
            games={gamesOpp}
            overrides={overrides}
            onOverride={setOverride}
          />
        </div>
        <p className="text-[11px] text-ink-3">
          Players listed as out are projected at reduced or zero games automatically ({[...myTeam.playerIds, ...oppTeam.playerIds].filter((id) => {
            const p = model.player(id);
            return p && isUnavailable(p);
          }).length}{" "}
          currently flagged). Benching an opponent&apos;s player is a what-if, not a prediction of their lineup.
        </p>
      </div>

      <Modal open={totalsOpen} onClose={() => setTotalsOpen(false)} title="Current weekly totals" wide>
        <TotalsEditor matchup={m} keys={model.keys as StatKey[]} onClose={() => setTotalsOpen(false)} />
      </Modal>
      <Modal open={setupOpen} onClose={() => setSetupOpen(false)} title="Change matchup">
        <SetupMatchup onDone={() => setSetupOpen(false)} />
      </Modal>
    </>
  );
}
