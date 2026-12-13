"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight, CalendarDays, Database, FlaskConical, HeartPulse, Link2, Upload } from "lucide-react";
import { BriefingCard } from "@/components/ai/BriefingCard";
import { CategoryBars } from "@/components/charts/CategoryBars";
import { PlayerLink } from "@/components/player/PlayerLink";
import { Badge, Button, ButtonLink, Card, EmptyState, InjuryBadge, Notice, PageHeader, signed } from "@/components/ui";
import { findTrades } from "@/lib/analytics/finder";
import { projectMatchup } from "@/lib/analytics/matchup";
import { analyzeRoster } from "@/lib/analytics/roster";
import { addDays, hasScheduleCoverage } from "@/lib/analytics/schedule";
import { formatCategory } from "@/lib/analytics/stats";
import { rankFreeAgents } from "@/lib/analytics/waivers";
import { useModel, useToday } from "@/lib/store/hooks";
import { isSampleMode, useApp } from "@/lib/store/store";

export default function Dashboard() {
  const model = useModel();
  const today = useToday();
  const loadSample = useApp((s) => s.loadSample);
  const sample = useApp(isSampleMode);
  const { data } = model;
  const my = model.myTeam;
  const myPlayers = (my?.playerIds ?? []).map((id) => data.players[id]).filter(Boolean);

  const analysis = useMemo(() => analyzeRoster(model), [model]);
  const waivers = useMemo(() => rankFreeAgents(model, data.schedule, { today, impactTopN: 5 }).slice(0, 5), [model, data.schedule, today]);
  const trades = useMemo(() => findTrades(model, { maxPerSide: 2, limit: 3, untouchable: useApp.getState().untouchable }), [model]);
  const matchup = useMemo(
    () => (data.matchup ? projectMatchup(model, data.matchup, data.schedule, { from: today }) : undefined),
    [model, data.matchup, data.schedule, today],
  );

  if (myPlayers.length === 0) {
    return (
      <div>
        <PageHeader title="Welcome to FantasyIQ" description="Your Yahoo Fantasy Basketball companion. Add your league data to get started — nothing is shown until real or clearly-labeled sample data exists." />
        <div className="grid gap-4 md:grid-cols-3">
          <Card title="Connect Yahoo" subtitle="Import league settings, rosters, standings and matchups">
            <p className="mb-4 text-xs leading-relaxed text-ink-3">
              Requires a Yahoo developer app (Client ID/secret in server env vars). Yahoo access may need approval, so the other options below work without it.
            </p>
            <ButtonLink href="/data#yahoo">
              <Link2 size={14} /> Set up Yahoo
            </ButtonLink>
          </Card>
          <Card title="Enter or import your roster" subtitle="Manual entry or CSV upload">
            <p className="mb-4 text-xs leading-relaxed text-ink-3">
              Add players by hand or upload a CSV of rosters and stats. Optional: connect an NBA stats provider to fill stats and schedules automatically.
            </p>
            <ButtonLink href="/data#csv">
              <Upload size={14} /> Import data
            </ButtonLink>
          </Card>
          <Card title="Explore with sample data" subtitle="Fictional league, clearly labeled">
            <p className="mb-4 text-xs leading-relaxed text-ink-3">
              Loads an 8-team league of fictional players and a generated schedule so you can try every feature. Replace it with your real data at any time.
            </p>
            <Button onClick={loadSample}>
              <FlaskConical size={14} /> Load sample league
            </Button>
          </Card>
        </div>
      </div>
    );
  }

  const injuries = [...myPlayers, ...(data.matchup ? (data.teams.find((t) => t.id === data.matchup!.opponent.teamId)?.playerIds ?? []).map((id) => data.players[id]) : [])]
    .filter((p) => p && p.injury && p.injury.status !== "healthy" && p.injury.status !== "unknown");

  const scheduleKnown = hasScheduleCoverage(data.schedule, today, addDays(today, 2));
  const myTeams = new Set(myPlayers.map((p) => p.nbaTeam));
  const upcoming = data.schedule
    .filter((g) => g.date >= today && g.date <= addDays(today, 2) && (myTeams.has(g.home) || myTeams.has(g.away)))
    .slice(0, 12);

  const recent = myPlayers
    .flatMap((p) => (p.gameLog ?? []).slice(0, 1).map((g) => ({ p, g })))
    .filter(({ g }) => g.date >= addDays(today, -4))
    .sort((a, b) => b.g.pts + b.g.reb + b.g.ast - (a.g.pts + a.g.reb + a.g.ast))
    .slice(0, 6);

  const standings = [...data.standings].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));

  return (
    <div className="space-y-4">
      <PageHeader
        title={my?.name ?? "Dashboard"}
        description={
          <>
            {data.settings.teamCount}-team {data.settings.format === "roto" ? "roto" : "head-to-head"} · {data.settings.categories.map((c) => c.label).join(", ")}
          </>
        }
      />
      {sample && (
        <Notice tone="sample">
          You are viewing <strong>sample data</strong>: fictional players, stats and schedule generated for demonstration. Replace it under{" "}
          <Link className="underline" href="/data">
            Data &amp; Imports
          </Link>
          .
        </Notice>
      )}

      <BriefingCard />

      <div className="grid gap-4 xl:grid-cols-3">
        <Card
          title="Weekly matchup"
          subtitle={matchup && data.matchup ? `Week ${data.matchup.week} · vs ${data.teams.find((t) => t.id === data.matchup!.opponent.teamId)?.name}` : undefined}
          action={<ButtonLink href="/matchup">Simulate <ArrowRight size={13} /></ButtonLink>}
          className="xl:col-span-2"
        >
          {matchup ? (
            <div>
              <div className="mb-3 flex items-baseline gap-4">
                <div className="text-2xl font-semibold tabular">{matchup.expectedWins.toFixed(1)}</div>
                <div className="text-xs text-ink-3">
                  expected categories won of {model.cats.length}
                  {matchup.scheduleBasis === "estimate" && " · games estimated (no schedule data)"}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="stat-table">
                  <thead>
                    <tr>
                      <th>Cat</th>
                      <th>You now</th>
                      <th>Opp now</th>
                      <th>You proj.</th>
                      <th>Opp proj.</th>
                      <th>Win odds</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matchup.categories.map((c) => (
                      <tr key={c.cat.id}>
                        <td className="font-medium">{c.cat.label}</td>
                        <td>{formatCategory(c.cat, c.mineCurrent)}</td>
                        <td>{formatCategory(c.cat, c.oppCurrent)}</td>
                        <td className="text-ink-2">{formatCategory(c.cat, c.mineProjected)}</td>
                        <td className="text-ink-2">{formatCategory(c.cat, c.oppProjected)}</td>
                        <td>
                          <Badge tone={c.winProb >= 0.62 ? "good" : c.winProb <= 0.4 ? "bad" : "neutral"}>{Math.round(c.winProb * 100)}%</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[11px] text-ink-3">&ldquo;Now&rdquo; = actual totals so far ({data.matchup?.source}). Projections are estimates from per-game averages × remaining games.</p>
            </div>
          ) : (
            <EmptyState title="No matchup loaded" action={<ButtonLink href="/matchup">Set up matchup</ButtonLink>}>
              Import from Yahoo or pick your opponent and enter current category totals on the Matchup page.
            </EmptyState>
          )}
        </Card>

        <Card
          title="Category profile"
          subtitle={analysis ? `${analysis.h2hAvgWins.toFixed(1)} expected cats/week vs ${analysis.synthetic ? "an average team" : "the league"}` : undefined}
          action={<ButtonLink href="/roster">Analyze <ArrowRight size={13} /></ButtonLink>}
        >
          {analysis ? (
            <CategoryBars
              data={analysis.categories.map((c) => ({ id: c.cat.id, label: c.cat.label, winProb: c.winProb, rank: c.rank, teams: c.teams }))}
            />
          ) : (
            <EmptyState title="Not enough data" />
          )}
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="My roster" subtitle={`${myPlayers.length} players · ${model.window === "blend" ? "blended" : model.window} per-game`} className="xl:col-span-2" bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="stat-table">
              <thead>
                <tr>
                  <th>Player</th>
                  <th>MIN</th>
                  {model.cats.map((c) => (
                    <th key={c.id}>{c.label}</th>
                  ))}
                  <th>Value</th>
                </tr>
              </thead>
              <tbody>
                {[...myPlayers]
                  .sort((a, b) => model.value(b.id).total - model.value(a.id).total)
                  .map((p) => {
                    const l = model.line(p.id);
                    return (
                      <tr key={p.id}>
                        <td>
                          <PlayerLink player={p} />
                        </td>
                        <td>{l ? l.min.toFixed(1) : "—"}</td>
                        {model.cats.map((c) => {
                          if (!l) return <td key={c.id}>—</td>;
                          const v =
                            c.kind === "percentage"
                              ? (l[c.attempts as "fga"] ?? 0) > 0
                                ? formatCategory(c, (l[c.makes as "fgm"] ?? 0) / (l[c.attempts as "fga"] ?? 1))
                                : "—"
                              : ((l[c.stat as "pts"] as number | undefined) ?? 0).toFixed(1);
                          return <td key={c.id}>{v}</td>;
                        })}
                        <td className="font-medium">{model.value(p.id).total.toFixed(1)}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="League standings" action={<ButtonLink href="/league">League</ButtonLink>} bodyClassName="p-0">
          {standings.length ? (
            <table className="stat-table">
              <thead>
                <tr>
                  <th>Team</th>
                  <th>W-L-T</th>
                  <th>Pct</th>
                </tr>
              </thead>
              <tbody>
                {standings.map((r) => {
                  const t = data.teams.find((x) => x.id === r.teamId);
                  const g = r.wins + r.losses + r.ties;
                  return (
                    <tr key={r.teamId} className={t?.isMine ? "text-accent" : undefined}>
                      <td>
                        <span className="mr-2 text-ink-3">{r.rank ?? "–"}</span>
                        {t?.name ?? r.teamId}
                      </td>
                      <td>
                        {r.wins}-{r.losses}-{r.ties}
                      </td>
                      <td>{g ? ((r.wins + r.ties / 2) / g).toFixed(3).replace(/^0/, "") : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="p-4">
              <EmptyState title="No standings yet">Import from Yahoo or enter records on the League page.</EmptyState>
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card title="Recent performances" subtitle="Most recent game, last 4 days">
          {recent.length ? (
            <ul className="space-y-2.5">
              {recent.map(({ p, g }) => (
                <li key={p.id} className="flex items-center justify-between gap-2 text-xs">
                  <PlayerLink player={p} sub={false} />
                  <span className="shrink-0 tabular text-ink-2">
                    {g.pts}p {g.reb}r {g.ast}a {g.stl}s {g.blk}b
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No recent game logs">Game logs come from an NBA stats provider or CSV import.</EmptyState>
          )}
        </Card>

        <Card title="Upcoming games" subtitle="Your players · next 3 days" action={<CalendarDays size={14} className="text-ink-3" />}>
          {scheduleKnown ? (
            upcoming.length ? (
              <ul className="space-y-2 text-xs">
                {upcoming.map((g) => {
                  const mine = myPlayers.filter((p) => p.nbaTeam === g.home || p.nbaTeam === g.away);
                  return (
                    <li key={g.id} className="flex items-start justify-between gap-2">
                      <span className="tabular text-ink-3">{g.date.slice(5)}</span>
                      <span className="flex-1 font-medium">
                        {g.away} @ {g.home}
                      </span>
                      <span className="max-w-[55%] truncate text-right text-ink-3" title={mine.map((p) => p.name).join(", ")}>
                        {mine.map((p) => p.name.split(" ").slice(-1)[0]).join(", ")}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState title="No games for your players in the next 3 days" />
            )
          ) : (
            <EmptyState title="No schedule data" action={<ButtonLink href="/data#stats">Connect stats</ButtonLink>}>
              Connect the NBA stats provider or import a schedule CSV.
            </EmptyState>
          )}
        </Card>

        <Card title="Injury updates" subtitle="Your roster and this week's opponent" action={<HeartPulse size={14} className="text-ink-3" />}>
          {injuries.length ? (
            <ul className="space-y-2.5 text-xs">
              {injuries.map((p) => (
                <li key={p.id} className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/players/${p.id}`} className="font-medium hover:text-accent">
                      {p.name}
                    </Link>
                    <div className="truncate text-[11px] text-ink-3">
                      {my?.playerIds.includes(p.id) ? "Your team" : "Opponent"}
                      {p.injury?.note ? ` · ${p.injury.note}` : ""}
                    </div>
                  </div>
                  <InjuryBadge injury={p.injury} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No reported injuries">
              Injury status comes from Yahoo or manual entry. FantasyIQ never guesses injuries.
            </EmptyState>
          )}
        </Card>

        <Card title="Waiver targets" action={<ButtonLink href="/waivers">Scout</ButtonLink>}>
          {waivers.length ? (
            <ul className="space-y-2.5 text-xs">
              {waivers.map((c) => (
                <li key={c.player.id} className="flex items-center justify-between gap-2">
                  <PlayerLink player={c.player} />
                  <span className="shrink-0 text-right">
                    {c.h2hGain !== undefined && (
                      <span className={c.h2hGain >= 0 ? "text-good" : "text-bad"} title="Expected weekly category wins if swapped for your lowest-impact player">
                        {signed(c.h2hGain)} cats
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No free agents tracked" action={<ButtonLink href="/data">Add players</ButtonLink>}>
              Free agents are players you&apos;ve added that aren&apos;t on any roster.
            </EmptyState>
          )}
        </Card>
      </div>

      <Card title="Potential trades" subtitle="Generated from roster composition and category production — not from knowledge of other managers' preferences" action={<ButtonLink href="/trade-finder">All ideas <ArrowRight size={13} /></ButtonLink>}>
        {trades.length ? (
          <div className="grid gap-3 md:grid-cols-3">
            {trades.map((t, i) => (
              <Link
                key={i}
                href={`/trade?partner=${t.partner.id}&give=${t.give.join(",")}&get=${t.get.join(",")}`}
                className="rounded-lg border border-line bg-surface-2 p-3 text-xs hover:border-line-strong"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-medium text-ink">with {t.partner.name}</span>
                  <Badge tone="good">{signed(t.evaluation.me.delta)} cats/wk</Badge>
                </div>
                <div className="text-ink-3">You give</div>
                <div className="mb-1.5 text-ink">{t.give.map((id) => data.players[id]?.name).join(", ")}</div>
                <div className="text-ink-3">You get</div>
                <div className="text-ink">{t.get.map((id) => data.players[id]?.name).join(", ")}</div>
                <p className="mt-2 text-ink-3">{t.rationale[0]}</p>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState title={model.otherTeams.length ? "No mutually beneficial trades found" : "Add other teams' rosters to find trades"} icon={<Database size={20} />}>
            The trade finder needs the other managers&apos; rosters (import from Yahoo, or enter them on the League page).
          </EmptyState>
        )}
      </Card>

    </div>
  );
}
