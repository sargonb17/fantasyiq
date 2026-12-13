"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { ZChip } from "@/components/ui";
import type { LeagueModel } from "@/lib/analytics/model";
import { formatCategory, minutesTrend } from "@/lib/analytics/stats";
import type { CategoryDef, Player, StatLine } from "@/lib/domain/types";
import { PlayerLink } from "./PlayerLink";

export function catCell(cat: CategoryDef, line: StatLine | undefined) {
  if (!line) return "—";
  if (cat.kind === "percentage") {
    const m = (line[cat.makes as keyof StatLine] as number) ?? 0;
    const a = (line[cat.attempts as keyof StatLine] as number) ?? 0;
    return a > 0 ? formatCategory(cat, m / a) : "—";
  }
  const v = (line[cat.stat as keyof StatLine] as number | undefined) ?? 0;
  return v.toFixed(1);
}

export interface Column {
  key: string;
  label: string;
  render: (p: Player) => ReactNode;
  sort?: (p: Player) => number;
  title?: string;
}

/**
 * Compact, sortable player stat table. Shows per-game values for the model's
 * window, or z-scores when `mode` is "z".
 */
export function StatTable({
  players,
  model,
  mode = "stats",
  extraColumns = [],
  leadingColumns = [],
  defaultSort = "value",
  empty,
}: {
  players: Player[];
  model: LeagueModel;
  mode?: "stats" | "z";
  extraColumns?: Column[];
  leadingColumns?: Column[];
  defaultSort?: string;
  empty?: ReactNode;
}) {
  const [sortKey, setSortKey] = useState(defaultSort);
  const [desc, setDesc] = useState(true);

  const columns: Column[] = useMemo(() => {
    const base: Column[] = [
      {
        key: "gp",
        label: "GP",
        render: (p) => model.line(p.id)?.gp ?? "—",
        sort: (p) => model.line(p.id)?.gp ?? -1,
      },
      {
        key: "min",
        label: "MIN",
        render: (p) => {
          const l = model.line(p.id);
          const t = minutesTrend(p);
          return (
            <span>
              {l ? l.min.toFixed(1) : "—"}
              {t !== undefined && Math.abs(t) >= 3 && (
                <span className={t > 0 ? "ml-1 text-[10px] text-good" : "ml-1 text-[10px] text-bad"} title="L14 vs season minutes">
                  {t > 0 ? "▲" : "▼"}
                  {Math.abs(t).toFixed(0)}
                </span>
              )}
            </span>
          );
        },
        sort: (p) => model.line(p.id)?.min ?? -1,
      },
      ...model.cats.map<Column>((c) => ({
        key: c.id,
        label: c.label,
        render: (p) => (mode === "z" ? <ZChip z={model.value(p.id).z[c.id] ?? 0} /> : catCell(c, model.line(p.id))),
        sort: (p) => {
          if (mode === "z") return model.value(p.id).z[c.id] ?? 0;
          const l = model.line(p.id);
          if (!l) return -999;
          if (c.kind === "percentage") {
            const a = (l[c.attempts as keyof StatLine] as number) ?? 0;
            return a > 0 ? ((l[c.makes as keyof StatLine] as number) ?? 0) / a : -1;
          }
          const v = (l[c.stat as keyof StatLine] as number) ?? 0;
          return c.higherIsBetter ? v : -v;
        },
      })),
      {
        key: "value",
        label: "Value",
        title: "Sum of category z-scores vs the player pool (priority-weighted in parentheses)",
        render: (p) => <span className="font-medium text-ink">{model.value(p.id).total.toFixed(1)}</span>,
        sort: (p) => model.value(p.id).total,
      },
    ];
    return [...leadingColumns, ...base, ...extraColumns];
  }, [model, mode, extraColumns, leadingColumns]);

  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sort) return players;
    const s = [...players].sort((a, b) => col.sort!(b) - col.sort!(a));
    return desc ? s : s.reverse();
  }, [players, columns, sortKey, desc]);

  if (players.length === 0 && empty) return <>{empty}</>;

  return (
    <div className="overflow-x-auto">
      <table className="stat-table">
        <thead>
          <tr>
            <th>Player</th>
            {columns.map((c) => (
              <th
                key={c.key}
                className={c.sort ? "sortable" : undefined}
                title={c.title}
                onClick={() => {
                  if (!c.sort) return;
                  if (sortKey === c.key) setDesc(!desc);
                  else {
                    setSortKey(c.key);
                    setDesc(true);
                  }
                }}
              >
                <span className="inline-flex items-center gap-0.5">
                  {c.label}
                  {sortKey === c.key && (desc ? <ChevronDown size={11} /> : <ChevronUp size={11} />)}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((p) => (
            <tr key={p.id}>
              <td className="min-w-[180px]">
                <PlayerLink player={p} />
              </td>
              {columns.map((c) => (
                <td key={c.key}>{c.render(p)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
