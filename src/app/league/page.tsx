"use client";

import { useMemo, useState } from "react";
import { Plus, Star, Trash2, UserMinus } from "lucide-react";
import { PlayerLink } from "@/components/player/PlayerLink";
import { Badge, Button, Card, EmptyState, Input, Notice, PageHeader, Select, cn } from "@/components/ui";
import { categoryValue, formatCategory } from "@/lib/analytics/stats";
import { useModel } from "@/lib/store/hooks";
import { useApp } from "@/lib/store/store";
import type { StandingRow } from "@/lib/domain/types";

function CategoryRankTable() {
  const model = useModel();
  const teams = model.data.teams.filter((t) => t.playerIds.length > 0);
  const ranks = useMemo(() => model.categoryRanks(), [model]);
  if (teams.length < 2) return null;
  const n = teams.length;
  return (
    <Card
      title="Category ranks by team"
      subtitle="Weekly category production projected from each roster's per-game stats (FantasyIQ estimate). 1 = best."
      bodyClassName="p-0"
    >
      <div className="overflow-x-auto">
        <table className="stat-table">
          <thead>
            <tr>
              <th>Team</th>
              {model.cats.map((c) => (
                <th key={c.id}>{c.label}</th>
              ))}
              <th title="Average category rank">Avg</th>
            </tr>
          </thead>
          <tbody>
            {teams
              .map((t) => ({ t, avg: model.cats.reduce((s, c) => s + (ranks[t.id]?.[c.id] ?? n), 0) / model.cats.length }))
              .sort((a, b) => a.avg - b.avg)
              .map(({ t, avg }) => {
                const totals = model.teamTotals(t);
                return (
                  <tr key={t.id} className={t.isMine ? "text-accent" : undefined}>
                    <td className="font-medium">{t.name}</td>
                    {model.cats.map((c) => {
                      const r = ranks[t.id]?.[c.id] ?? n;
                      // Sequential single-hue shading: darker = better rank.
                      const strength = (n - r) / Math.max(1, n - 1);
                      return (
                        <td key={c.id} title={`${c.label}: ${formatCategory(c, categoryValue(c, totals))} per week`}>
                          <span
                            className="inline-block min-w-[26px] rounded px-1 py-0.5 text-center"
                            style={{ background: `rgba(51,140,237,${0.08 + strength * 0.5})`, color: strength > 0.6 ? "#fff" : undefined }}
                          >
                            {r}
                          </span>
                        </td>
                      );
                    })}
                    <td className="font-medium">{avg.toFixed(1)}</td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function StandingsEditor() {
  const teams = useApp((s) => s.teams);
  const standings = useApp((s) => s.standings);
  const setStandings = useApp((s) => s.setStandings);
  const rows: StandingRow[] = teams.map((t) => standings.find((r) => r.teamId === t.id) ?? { teamId: t.id, wins: 0, losses: 0, ties: 0 });
  const update = (teamId: string, patch: Partial<StandingRow>) => {
    const next = rows.map((r) => (r.teamId === teamId ? { ...r, ...patch } : { ...r }));
    const score = (r: StandingRow) => r.wins + r.ties / 2 - r.losses;
    const ranked = [...next].sort((a, b) => score(b) - score(a));
    ranked.forEach((r, i) => (r.rank = i + 1));
    setStandings(ranked);
  };
  return (
    <Card title="Standings" subtitle="Category W-L-T records. Imported from Yahoo when connected; editable here." bodyClassName="p-0">
      <table className="stat-table">
        <thead>
          <tr>
            <th>Team</th>
            <th>W</th>
            <th>L</th>
            <th>T</th>
            <th>Rank</th>
          </tr>
        </thead>
        <tbody>
          {[...rows]
            .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
            .map((r) => {
              const t = teams.find((x) => x.id === r.teamId)!;
              return (
                <tr key={r.teamId}>
                  <td className={cn("font-medium", t.isMine && "text-accent")}>{t.name}</td>
                  {(["wins", "losses", "ties"] as const).map((k) => (
                    <td key={k}>
                      <Input
                        type="number"
                        min={0}
                        value={r[k]}
                        onChange={(e) => update(r.teamId, { [k]: Math.max(0, Number(e.target.value) || 0) })}
                        className="h-7 w-16 text-right tabular"
                        aria-label={`${t.name} ${k}`}
                      />
                    </td>
                  ))}
                  <td className="text-ink-3">{r.rank ?? "—"}</td>
                </tr>
              );
            })}
        </tbody>
      </table>
    </Card>
  );
}

export default function LeaguePage() {
  const model = useModel();
  const { teams, players } = model.data;
  const addTeam = useApp((s) => s.addTeam);
  const updateTeam = useApp((s) => s.updateTeam);
  const removeTeam = useApp((s) => s.removeTeam);
  const setMyTeam = useApp((s) => s.setMyTeam);
  const assignPlayer = useApp((s) => s.assignPlayer);
  const teamCount = useApp((s) => s.settings.teamCount);
  const [newName, setNewName] = useState("");
  const [selected, setSelected] = useState<string>(teams.find((t) => t.isMine)?.id ?? teams[0]?.id ?? "");
  const [confirmDelete, setConfirmDelete] = useState<string>();
  const [addPick, setAddPick] = useState("");
  const team = teams.find((t) => t.id === selected);
  const freeAgents = model.freeAgents.sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="space-y-4">
      <PageHeader title="League" description="Teams, rosters and standings. Other teams' rosters power the trade finder and league comparisons." />
      {teams.length < teamCount && (
        <Notice tone="info">
          {teams.length} of {teamCount} teams entered. Add the other managers&apos; rosters (or import from Yahoo) for league-relative analysis.
        </Notice>
      )}

      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <Card title="Teams" bodyClassName="p-2">
          <ul className="space-y-0.5">
            {teams.map((t) => (
              <li key={t.id}>
                <button
                  onClick={() => setSelected(t.id)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-[13px]",
                    t.id === selected ? "bg-surface-3 text-ink" : "text-ink-2 hover:bg-surface-2",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-1.5 truncate">
                    {t.isMine && <Star size={12} className="shrink-0 fill-accent text-accent" />}
                    <span className="truncate">{t.name}</span>
                  </span>
                  <span className="text-[11px] text-ink-3">{t.playerIds.length}</span>
                </button>
              </li>
            ))}
          </ul>
          <form
            className="mt-2 flex gap-1.5 border-t border-line p-1 pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newName.trim()) return;
              const id = addTeam({ name: newName.trim(), playerIds: [], isMine: false });
              setSelected(id);
              setNewName("");
            }}
          >
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New team name" className="min-w-0 flex-1" />
            <Button type="submit" size="md" aria-label="Add team">
              <Plus size={14} />
            </Button>
          </form>
        </Card>

        {team ? (
          <Card
            title={
              <span className="flex items-center gap-2">
                {team.name} {team.isMine && <Badge tone="accent">My team</Badge>}
              </span>
            }
            action={
              <>
                {!team.isMine && (
                  <Button size="sm" onClick={() => setMyTeam(team.id)}>
                    <Star size={12} /> Set as my team
                  </Button>
                )}
                {confirmDelete === team.id ? (
                  <>
                    <Button size="sm" variant="danger" onClick={() => { removeTeam(team.id); setConfirmDelete(undefined); setSelected(teams.find((t) => t.id !== team.id)?.id ?? ""); }}>
                      Confirm delete
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(undefined)}>
                      Cancel
                    </Button>
                  </>
                ) : (
                  !team.isMine && (
                    <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(team.id)} aria-label="Delete team">
                      <Trash2 size={12} />
                    </Button>
                  )
                )}
              </>
            }
          >
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] uppercase tracking-wide text-ink-3">Team name</label>
                <Input className="w-full" value={team.name} onChange={(e) => updateTeam(team.id, { name: e.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-[11px] uppercase tracking-wide text-ink-3">Manager</label>
                <Input className="w-full" value={team.manager ?? ""} onChange={(e) => updateTeam(team.id, { manager: e.target.value })} />
              </div>
            </div>

            <div className="mb-3 flex flex-wrap items-end gap-2">
              <div className="min-w-[260px] flex-1">
                <label className="mb-1 block text-[11px] uppercase tracking-wide text-ink-3">Add a player from free agents</label>
                <Select className="w-full" value={addPick} onChange={(e) => setAddPick(e.target.value)}>
                  <option value="">Select a player…</option>
                  {freeAgents.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.nbaTeam} {p.positions.join("/")}
                    </option>
                  ))}
                </Select>
              </div>
              <Button
                onClick={() => {
                  if (addPick) assignPlayer(addPick, team.id);
                  setAddPick("");
                }}
                disabled={!addPick}
              >
                <Plus size={13} /> Add to roster
              </Button>
            </div>
            {freeAgents.length === 0 && (
              <p className="mb-3 text-xs text-ink-3">No free agents in the player pool. Add players on the Data &amp; Imports page.</p>
            )}

            {team.playerIds.length ? (
              <table className="stat-table">
                <thead>
                  <tr>
                    <th>Player</th>
                    <th>MIN</th>
                    <th>Value</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {team.playerIds
                    .map((id) => players[id])
                    .filter(Boolean)
                    .sort((a, b) => model.value(b.id).total - model.value(a.id).total)
                    .map((p) => (
                      <tr key={p.id}>
                        <td>
                          <PlayerLink player={p} />
                        </td>
                        <td>{model.line(p.id)?.min.toFixed(1) ?? "—"}</td>
                        <td>{model.value(p.id).total.toFixed(1)}</td>
                        <td>
                          <Button size="sm" variant="ghost" onClick={() => assignPlayer(p.id, null)} title="Move to free agents">
                            <UserMinus size={12} /> Release
                          </Button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            ) : (
              <EmptyState title="No players on this roster yet" />
            )}
          </Card>
        ) : (
          <EmptyState title="No team selected" />
        )}
      </div>

      <CategoryRankTable />
      <StandingsEditor />
    </div>
  );
}
