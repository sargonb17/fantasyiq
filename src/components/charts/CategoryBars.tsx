"use client";

import { CheckCircle2, MinusCircle, XCircle } from "lucide-react";
import { cn } from "@/components/ui";

export interface CategoryBarDatum {
  id: string;
  label: string;
  /** 0..1 probability of winning the category. */
  winProb: number;
  /** Optional comparison probability (e.g. after a trade). */
  after?: number;
  detail?: string;
  rank?: number;
  teams?: number;
}

/**
 * Horizontal win-probability bars centred on 50%. Uses the status palette
 * paired with an icon + label so color never carries meaning alone.
 */
export function CategoryBars({ data, showRank = true }: { data: CategoryBarDatum[]; showRank?: boolean }) {
  return (
    <div className="space-y-1.5" role="table" aria-label="Category win probabilities">
      {data.map((d) => {
        const p = d.after ?? d.winProb;
        const state = p >= 0.62 ? "good" : p <= 0.4 ? "bad" : "neutral";
        const Icon = state === "good" ? CheckCircle2 : state === "bad" ? XCircle : MinusCircle;
        const left = Math.min(p, 0.5);
        const width = Math.abs(p - 0.5);
        return (
          <div
            key={d.id}
            role="row"
            className="group grid grid-cols-[44px_1fr_88px] items-center gap-2 text-xs"
            title={`${d.label}: ${Math.round(p * 100)}% weekly win odds${d.detail ? ` · ${d.detail}` : ""}`}
          >
            <span role="cell" className="font-medium text-ink-2">
              {d.label}
            </span>
            <div role="cell" className="relative h-[18px] rounded bg-surface-2">
              <div className="absolute inset-y-0 left-1/2 w-px bg-line-strong" />
              {d.after !== undefined && (
                <div
                  className="absolute top-1/2 h-[2px] -translate-y-1/2 bg-ink-3/60"
                  style={{ left: `${Math.min(d.winProb, p) * 100}%`, width: `${Math.abs(p - d.winProb) * 100}%` }}
                />
              )}
              <div
                className={cn(
                  "absolute inset-y-[3px] rounded-[3px] transition-all",
                  state === "good" && "bg-good/80",
                  state === "bad" && "bg-bad/80",
                  state === "neutral" && "bg-ink-3/60",
                )}
                style={{ left: `${left * 100}%`, width: `${Math.max(width * 100, 0.8)}%` }}
              />
            </div>
            <span role="cell" className="flex items-center justify-end gap-1 tabular text-ink-2">
              <Icon size={12} className={state === "good" ? "text-good" : state === "bad" ? "text-bad" : "text-ink-3"} />
              <span className="sr-only">{state === "good" ? "Strength" : state === "bad" ? "Weakness" : "Neutral"}</span>
              {Math.round(p * 100)}%
              {d.after !== undefined && (
                <span className={cn("text-[10px]", d.after - d.winProb >= 0 ? "text-good" : "text-bad")}>
                  {d.after - d.winProb >= 0 ? "+" : ""}
                  {Math.round((d.after - d.winProb) * 100)}
                </span>
              )}
              {showRank && d.rank !== undefined && d.after === undefined && (
                <span className="ml-1 text-[10px] text-ink-3">#{d.rank}</span>
              )}
            </span>
          </div>
        );
      })}
      <div className="grid grid-cols-[44px_1fr_88px] gap-2 text-[10px] text-ink-3">
        <span />
        <div className="flex justify-between">
          <span>0%</span>
          <span>50%</span>
          <span>100%</span>
        </div>
        <span className="text-right">win odds</span>
      </div>
    </div>
  );
}
