"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { Button, Card, Notice } from "@/components/ui";
import { buildAdvisorContext } from "@/lib/ai/context";
import { streamAdvisor, useAiStatus } from "@/lib/ai/client";
import { projectMatchup } from "@/lib/analytics/matchup";
import { analyzeRoster } from "@/lib/analytics/roster";
import { rankFreeAgents } from "@/lib/analytics/waivers";
import { useModel, useToday } from "@/lib/store/hooks";
import { useApp } from "@/lib/store/store";
import { Markdown } from "./Markdown";

/** Deterministic summary used when no AI key is configured. Built only from app data. */
function useAutoSummary() {
  const model = useModel();
  const today = useToday();
  return useMemo(() => {
    const lines: string[] = [];
    const a = analyzeRoster(model);
    if (a) {
      if (a.strengths.length) lines.push(`**Strengths:** ${a.strengths.map((c) => c.cat.label).join(", ")}.`);
      if (a.weaknesses.length) lines.push(`**Weaknesses:** ${a.weaknesses.map((c) => c.cat.label).join(", ")}.`);
    }
    const m = model.data.matchup;
    if (m) {
      const p = projectMatchup(model, m, model.data.schedule, { from: today });
      if (p) {
        lines.push(`**Matchup:** projected ${p.expectedWins.toFixed(1)} of ${model.cats.length} categories (model estimate).`);
        if (p.target.length) lines.push(`**Swing categories to target:** ${p.target.map((c) => c.label).join(", ")}.`);
      }
    }
    const injured = (model.myTeam?.playerIds ?? [])
      .map((id) => model.player(id))
      .filter((p) => p?.injury && !["healthy", "unknown"].includes(p.injury.status));
    if (injured.length) lines.push(`**Injuries:** ${injured.map((p) => `${p!.name} (${p!.injury!.status})`).join(", ")}.`);
    const fa = rankFreeAgents(model, model.data.schedule, { today, impactTopN: 1 })[0];
    if (fa) lines.push(`**Top waiver target:** ${fa.player.name}${fa.flags[0] ? ` — ${fa.flags[0].toLowerCase()}` : ""}.`);
    return lines.map((l) => `- ${l}`).join("\n");
  }, [model, today]);
}

export function BriefingCard() {
  const status = useAiStatus();
  const model = useModel();
  const today = useToday();
  const briefing = useApp((s) => s.briefing);
  const setBriefing = useApp((s) => s.setBriefing);
  const untouchable = useApp((s) => s.untouchable);
  const [streaming, setStreaming] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();
  const auto = useAutoSummary();

  const current = briefing && briefing.date === today ? briefing : undefined;

  async function generate() {
    setError(undefined);
    setStreaming("");
    try {
      const context = buildAdvisorContext(model, today, untouchable);
      const text = await streamAdvisor({ mode: "briefing", context }, setStreaming);
      setBriefing({ date: today, text, generatedAt: new Date().toISOString(), model: status?.model });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStreaming(undefined);
    }
  }

  const text = streaming ?? current?.text;

  return (
    <Card
      title={
        <span className="inline-flex items-center gap-1.5">
          <Sparkles size={14} className="text-accent" /> Daily briefing
        </span>
      }
      subtitle={
        current && !streaming
          ? `Generated ${new Date(current.generatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} by ${current.model ?? "AI"} from your app data`
          : status?.configured
            ? "AI summary of your league data"
            : "Automatic summary (AI advisor not configured)"
      }
      action={
        status?.configured && (
          <Button size="sm" onClick={generate} disabled={streaming !== undefined}>
            <RefreshCw size={12} className={streaming !== undefined ? "animate-spin" : undefined} />
            {current ? "Regenerate" : "Generate"}
          </Button>
        )
      }
    >
      {error && <Notice tone="bad" className="mb-3">{error}</Notice>}
      {text ? (
        <Markdown>{text || "…"}</Markdown>
      ) : status?.configured ? (
        <div className="text-[13px] text-ink-3">
          <Markdown>{auto || "Not enough data yet."}</Markdown>
          <p className="mt-2 text-xs">Generate an AI briefing for a fuller read on today.</p>
        </div>
      ) : (
        <div>
          <Markdown>{auto || "Not enough data yet."}</Markdown>
          <p className="mt-2 text-xs text-ink-3">
            Set <code className="text-ink-2">ANTHROPIC_API_KEY</code> on the server to enable AI briefings and the{" "}
            <Link href="/advisor" className="underline">
              advisor
            </Link>
            .
          </p>
        </div>
      )}
    </Card>
  );
}
