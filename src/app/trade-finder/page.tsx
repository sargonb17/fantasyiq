"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Lock, LockOpen, MessageSquare } from "lucide-react";
import { PlayerLink } from "@/components/player/PlayerLink";
import { Badge, ButtonLink, Card, EmptyState, Notice, PageHeader, Segmented, Select, Skeleton, cn, signed } from "@/components/ui";
import { findTrades, teamFits, type TradeIdea } from "@/lib/analytics/finder";
import { useModel } from "@/lib/store/hooks";
import { useApp } from "@/lib/store/store";

const VERDICT: Record<TradeIdea["evaluation"]["verdict"], { label: string; tone: "good" | "warn" | "bad" }> = {
  "strong-accept": { label: "Strong upgrade", tone: "good" },
  accept: { label: "Upgrade", tone: "good" },
  marginal: { label: "Marginal", tone: "warn" },
  decline: { label: "Downgrade", tone: "bad" },
  "strong-decline": { label: "Big downgrade", tone: "bad" },
};

function tradeHref(t: TradeIdea) {
  const q = new URLSearchParams({ partner: t.partner.id, give: t.give.join(","), get: t.get.join(",") });
  return `/trade?${q.toString()}`;
}

function IdeaCard({ idea }: { idea: TradeIdea }) {
  const model = useModel();
  const e = idea.evaluation;
  const v = VERDICT[e.verdict];
  const moved = e.me.categories.filter((c) => Math.abs(c.winProbAfter - c.winProbBefore) >= 0.03).sort((a, b) => (b.winProbAfter - b.winProbBefore) - (a.winProbAfter - a.winProbBefore));
  const names = (ids: string[]) => ids.map((id) => model.player(id)?.name ?? id).join(" + ");
  const ask = `Should I offer ${names(idea.give)} for ${names(idea.get)} to ${idea.partner.name}?`;
  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          {idea.partner.name}
          <Badge>
            {idea.give.length}-for-{idea.get.length}
          </Badge>
        </span>
      }
      subtitle={idea.partner.manager ? `Manager: ${idea.partner.manager}` : undefined}
      action={<Badge tone={v.tone}>{v.label}</Badge>}
    >
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-3 text-xs">
        <div className="space-y-1.5">
          <div className="text-[11px] uppercase tracking-wide text-ink-3">You give</div>
          {idea.give.map((id) => {
            const p = model.player(id);
            return p ? <PlayerLink key={id} player={p} /> : null;
          })}
        </div>
        <ArrowLeftRight size={14} className="mt-6 text-ink-3" />
        <div className="space-y-1.5">
          <div className="text-[11px] uppercase tracking-wide text-ink-3">You get</div>
          {idea.get.map((id) => {
            const p = model.player(id);
            return p ? <PlayerLink key={id} player={p} /> : null;
          })}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-line bg-surface-2 p-3 text-xs">
        <div>
          <div className="text-ink-3">Your expected cats/week</div>
          <div className="mt-0.5 font-semibold tabular">
            <span className={e.me.delta >= 0 ? "text-good" : "text-bad"}>{signed(e.me.delta, 2)}</span>
          </div>
        </div>
        <div>
          <div className="text-ink-3">Their expected cats/week</div>
          <div className="mt-0.5 font-semibold tabular">
            <span className={e.partner.delta >= 0 ? "text-good" : "text-ink-2"}>{signed(e.partner.delta, 2)}</span>
          </div>
        </div>
      </div>

      {moved.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1">
          {moved.slice(0, 6).map((c) => {
            const d = c.winProbAfter - c.winProbBefore;
            return (
              <Badge key={c.cat.id} tone={d > 0 ? "good" : "bad"} title={`Win odds vs an average opponent: ${Math.round(c.winProbBefore * 100)}% → ${Math.round(c.winProbAfter * 100)}%`}>
                {c.cat.label} {d > 0 ? "▲" : "▼"} {Math.abs(Math.round(d * 100))}
              </Badge>
            );
          })}
        </div>
      )}

      <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-ink-2">
        {idea.rationale.map((r, i) => (
          <li key={i}>{r}</li>
        ))}
      </ul>

      <div className="mt-4 flex flex-wrap gap-2">
        <ButtonLink href={tradeHref(idea)}>Open in Trade Analyzer</ButtonLink>
        <Link href={`/advisor?q=${encodeURIComponent(ask)}`} className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium text-ink-2 hover:bg-surface-2 hover:text-ink">
          <MessageSquare size={13} /> Ask the advisor
        </Link>
      </div>
    </Card>
  );
}

export default function TradeFinderPage() {
  const model = useModel();
  const untouchable = useApp((s) => s.untouchable);
  const toggleUntouchable = useApp((s) => s.toggleUntouchable);
  const [maxPer, setMaxPer] = useState<"1" | "2" | "3">("2");
  const [partner, setPartner] = useState("all");
  const [result, setResult] = useState<{ key: unknown[]; ideas: TradeIdea[] }>();

  const fits = useMemo(() => teamFits(model), [model]);
  const myIds = model.myTeam?.playerIds ?? [];

  useEffect(() => {
    // Defer so the page paints (with a loading state) before the synchronous search runs.
    const t = setTimeout(() => {
      setResult({ key: [model, maxPer, untouchable], ideas: findTrades(model, { maxPerSide: Number(maxPer) as 1 | 2 | 3, untouchable, limit: 18 }) });
    }, 30);
    return () => clearTimeout(t);
  }, [model, maxPer, untouchable]);
  const fresh = result && result.key[0] === model && result.key[1] === maxPer && result.key[2] === untouchable;
  const ideas = fresh ? result.ideas : undefined;

  if (!model.myTeam || !myIds.length) {
    return (
      <>
        <PageHeader title="Trade finder" />
        <EmptyState title="No roster yet" action={<ButtonLink href="/data">Import data</ButtonLink>}>
          Add your roster and at least one other team to scan for trades.
        </EmptyState>
      </>
    );
  }
  if (!model.otherTeams.some((t) => t.playerIds.length)) {
    return (
      <>
        <PageHeader title="Trade finder" />
        <EmptyState title="No other rosters" action={<ButtonLink href="/league">Open league</ButtonLink>}>
          The finder needs other teams&apos; rosters to build packages. Import your league from Yahoo or add teams on the League page.
        </EmptyState>
      </>
    );
  }

  const shown = (ideas ?? []).filter((i) => partner === "all" || i.partner.id === partner);

  return (
    <>
      <PageHeader
        title="Trade finder"
        description="Scans every team for packages that raise your expected weekly category wins while also helping the other side on paper. It can't know what other managers value, so treat these as conversation starters."
        actions={
          <>
            <span className="text-xs text-ink-3">Max per side</span>
            <Segmented
              value={maxPer}
              onChange={setMaxPer}
              options={[
                { value: "1", label: "1" },
                { value: "2", label: "2" },
                { value: "3", label: "3" },
              ]}
            />
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={partner} onChange={(e) => setPartner(e.target.value)}>
              <option value="all">All teams</option>
              {model.otherTeams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
            {ideas && <span className="text-xs text-ink-3">{shown.length} ideas</span>}
          </div>
          {!ideas ? (
            <div className="grid gap-4 md:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-64" />
              ))}
            </div>
          ) : shown.length ? (
            <div className="grid gap-4 md:grid-cols-2">
              {shown.map((idea, i) => (
                <IdeaCard key={`${idea.partner.id}-${idea.give.join()}-${idea.get.join()}-${i}`} idea={idea} />
              ))}
            </div>
          ) : (
            <EmptyState title="No mutually beneficial packages found">
              Nothing in this search improved your team without clearly hurting the other side. Try allowing more players per side, unlocking some untouchables, or build a custom offer in the Trade Analyzer.
            </EmptyState>
          )}
          {model.data.settings.settingsSource === "sample" && <Notice tone="sample">Ideas are generated from the fictional sample league.</Notice>}
        </div>

        <div className="space-y-4">
          <Card title="Team fits" subtitle="Where each team's strengths cover your weaknesses, and vice versa" bodyClassName="space-y-3 p-3">
            {fits.map((f) => (
              <button
                key={f.team.id}
                onClick={() => setPartner(partner === f.team.id ? "all" : f.team.id)}
                className={cn(
                  "block w-full rounded-lg border p-2.5 text-left text-xs transition-colors",
                  partner === f.team.id ? "border-accent bg-accent-soft" : "border-line bg-surface-2 hover:border-line-strong",
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-ink">{f.team.name}</span>
                  <span className="tabular text-ink-3">fit {f.compatibility.toFixed(1)}</span>
                </div>
                <div className="mt-1.5 text-ink-3">
                  They have: {f.theyCanOffer.length ? f.theyCanOffer.map((c) => c.label).join(", ") : "—"}
                </div>
                <div className="text-ink-3">They need: {f.iCanOffer.length ? f.iCanOffer.map((c) => c.label).join(", ") : "—"}</div>
              </button>
            ))}
          </Card>

          <Card title="Untouchables" subtitle="Locked players are never offered" bodyClassName="p-0">
            <ul className="divide-y divide-line">
              {myIds.map((id) => {
                const p = model.player(id);
                if (!p) return null;
                const locked = untouchable.includes(id);
                return (
                  <li key={id} className="flex items-center justify-between px-3 py-2 text-xs">
                    <PlayerLink player={p} />
                    <button
                      onClick={() => toggleUntouchable(id)}
                      className={cn("rounded p-1", locked ? "text-warn" : "text-ink-3 hover:text-ink")}
                      aria-label={locked ? `Unlock ${p.name}` : `Lock ${p.name}`}
                      aria-pressed={locked}
                      title={locked ? "Untouchable" : "Available to trade"}
                    >
                      {locked ? <Lock size={13} /> : <LockOpen size={13} />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
