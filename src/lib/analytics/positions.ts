import type { Player, Position, RosterSlot } from "@/lib/domain/types";
import { POSITIONS } from "@/lib/domain/types";
import { isUnavailable } from "./stats";

export interface PositionalReport {
  /** Active (non-bench, non-IL) slots that can't be filled by healthy players. */
  unfilled: string[];
  /** Number of healthy players eligible at each position. */
  depth: Record<Position, number>;
}

/** Maximum bipartite matching of healthy players to active roster slots. */
export function positionalReport(players: Player[], slots: RosterSlot[]): PositionalReport {
  const healthy = players.filter((p) => !isUnavailable(p));
  const expanded: { slot: string; eligible: RosterSlot["eligible"] }[] = [];
  for (const s of slots.filter((s) => s.active)) {
    for (let i = 0; i < s.count; i++) expanded.push({ slot: s.slot, eligible: s.eligible });
  }
  // Fill restrictive slots first for a stable, readable result.
  expanded.sort((a, b) => width(a.eligible) - width(b.eligible));

  const matchOfPlayer = new Map<number, number>(); // player idx -> slot idx
  const matchOfSlot = new Map<number, number>();
  const canPlay = (pi: number, si: number) => {
    const el = expanded[si].eligible;
    return el === "any" || healthy[pi].positions.some((pos) => el.includes(pos));
  };
  const tryAssign = (si: number, seen: Set<number>): boolean => {
    for (let pi = 0; pi < healthy.length; pi++) {
      if (!canPlay(pi, si) || seen.has(pi)) continue;
      seen.add(pi);
      const cur = matchOfPlayer.get(pi);
      if (cur === undefined || tryAssign(cur, seen)) {
        matchOfPlayer.set(pi, si);
        matchOfSlot.set(si, pi);
        return true;
      }
    }
    return false;
  };
  expanded.forEach((_, si) => tryAssign(si, new Set()));

  const unfilled = expanded.filter((_, si) => !matchOfSlot.has(si)).map((s) => s.slot);
  const depth = Object.fromEntries(POSITIONS.map((p) => [p, 0])) as Record<Position, number>;
  for (const p of healthy) for (const pos of p.positions) depth[pos] += 1;
  return { unfilled, depth };
}

function width(e: RosterSlot["eligible"]) {
  return e === "any" ? 99 : e.length;
}
