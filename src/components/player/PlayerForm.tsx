"use client";

import { useState } from "react";
import { Button, Input, Label, Select } from "@/components/ui";
import { EMPTY_LINE, NBA_TEAMS } from "@/lib/domain/defaults";
import type { InjuryStatus, Player, Position, StatLine, StatWindow } from "@/lib/domain/types";
import { POSITIONS, STAT_WINDOWS, WINDOW_LABEL } from "@/lib/domain/types";

const LINE_FIELDS: { key: keyof StatLine; label: string }[] = [
  { key: "gp", label: "GP" },
  { key: "min", label: "MIN" },
  { key: "fgm", label: "FGM" },
  { key: "fga", label: "FGA" },
  { key: "ftm", label: "FTM" },
  { key: "fta", label: "FTA" },
  { key: "tpm", label: "3PM" },
  { key: "pts", label: "PTS" },
  { key: "reb", label: "REB" },
  { key: "ast", label: "AST" },
  { key: "stl", label: "STL" },
  { key: "blk", label: "BLK" },
  { key: "tov", label: "TO" },
];

export const INJURY_OPTIONS: { value: InjuryStatus; label: string }[] = [
  { value: "healthy", label: "Healthy" },
  { value: "day-to-day", label: "Day-to-day" },
  { value: "questionable", label: "Questionable (GTD)" },
  { value: "doubtful", label: "Doubtful" },
  { value: "out", label: "Out" },
  { value: "out-for-season", label: "Out for season" },
  { value: "suspended", label: "Suspended" },
  { value: "unknown", label: "Unknown" },
];

export interface PlayerFormValue {
  name: string;
  nbaTeam: string;
  positions: Position[];
  injuryStatus: InjuryStatus;
  injuryNote: string;
  stats: Partial<Record<StatWindow, StatLine>>;
}

export function PlayerForm({
  initial,
  onSubmit,
  submitLabel = "Save player",
  extra,
}: {
  initial?: Player;
  onSubmit: (v: PlayerFormValue) => void;
  submitLabel?: string;
  extra?: React.ReactNode;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [team, setTeam] = useState(initial?.nbaTeam ?? "");
  const [positions, setPositions] = useState<Position[]>(initial?.positions ?? []);
  const [injuryStatus, setInjuryStatus] = useState<InjuryStatus>(initial?.injury?.status ?? "healthy");
  const [injuryNote, setInjuryNote] = useState(initial?.injury?.note ?? "");
  const [window, setWindow] = useState<StatWindow>("season");
  const [stats, setStats] = useState<Partial<Record<StatWindow, StatLine>>>(initial?.stats ?? {});
  const [error, setError] = useState<string>();

  const line = stats[window];
  const setField = (key: keyof StatLine, raw: string) => {
    const v = raw === "" ? 0 : Number(raw);
    if (!Number.isFinite(v) || v < 0) return;
    setStats((s) => ({ ...s, [window]: { ...(s[window] ?? EMPTY_LINE), [key]: v } }));
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return setError("Name is required.");
        if (!team) return setError("Select an NBA team.");
        if (positions.length === 0) return setError("Select at least one position.");
        for (const [w, l] of Object.entries(stats)) {
          if (!l) continue;
          if (l.fgm > l.fga || l.ftm > l.fta) return setError(`${WINDOW_LABEL[w as StatWindow]}: makes can't exceed attempts.`);
        }
        setError(undefined);
        onSubmit({ name: name.trim(), nbaTeam: team, positions, injuryStatus, injuryNote: injuryNote.trim(), stats });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-1">
          <Label>Name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} className="w-full" placeholder="Player name" />
        </div>
        <div>
          <Label>NBA team</Label>
          <Select value={team} onChange={(e) => setTeam(e.target.value)} className="w-full">
            <option value="">Select…</option>
            {Object.entries(NBA_TEAMS).map(([abbr, n]) => (
              <option key={abbr} value={abbr}>
                {abbr} — {n}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label>Positions</Label>
          <div className="flex gap-1">
            {POSITIONS.map((p) => (
              <button
                type="button"
                aria-pressed={positions.includes(p)}
                key={p}
                onClick={() => setPositions((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]))}
                className={`h-8 flex-1 rounded-md border text-xs font-medium ${positions.includes(p) ? "border-accent bg-accent-soft text-ink" : "border-line-strong bg-surface-2 text-ink-3"}`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
        <div>
          <Label>Injury status</Label>
          <Select value={injuryStatus} onChange={(e) => setInjuryStatus(e.target.value as InjuryStatus)} className="w-full">
            {INJURY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="sm:col-span-2">
          <Label>Injury note</Label>
          <Input value={injuryNote} onChange={(e) => setInjuryNote(e.target.value)} className="w-full" placeholder="Optional, e.g. ankle — re-evaluated next week" />
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <Label className="mb-0">Per-game averages</Label>
          <div className="flex gap-1">
            {STAT_WINDOWS.map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWindow(w)}
                className={`h-6 rounded px-2 text-[11px] ${w === window ? "bg-surface-3 text-ink" : "text-ink-3 hover:text-ink"}`}
              >
                {WINDOW_LABEL[w]}
                {stats[w] ? " •" : ""}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7 lg:grid-cols-13">
          {LINE_FIELDS.map((f) => (
            <div key={f.key}>
              <Label className="text-[10px]">{f.label}</Label>
              <Input
                type="number"
                step="0.1"
                min="0"
                inputMode="decimal"
                value={line ? String(line[f.key] ?? 0) : ""}
                placeholder="—"
                onChange={(e) => setField(f.key, e.target.value)}
                className="w-full px-1.5 text-right tabular"
                aria-label={`${WINDOW_LABEL[window]} ${f.label}`}
              />
            </div>
          ))}
        </div>
        <div className="mt-2 flex items-center gap-2 text-[11px] text-ink-3">
          Enter per-game averages from a source you trust. Leave a window empty if you don&apos;t have it.
          {line && (
            <button type="button" className="underline" onClick={() => setStats((s) => { const n = { ...s }; delete n[window]; return n; })}>
              Clear {WINDOW_LABEL[window]}
            </button>
          )}
        </div>
      </div>

      {extra}
      {error && <p className="text-xs text-bad">{error}</p>}
      <Button type="submit" variant="primary">
        {submitLabel}
      </Button>
    </form>
  );
}
