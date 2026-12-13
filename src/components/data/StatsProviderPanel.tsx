"use client";

import { useEffect, useState } from "react";
import { CalendarDays, RefreshCw } from "lucide-react";
import { Badge, Button, Card, Notice } from "@/components/ui";
import { addDays } from "@/lib/analytics/schedule";
import { windowsFromGameLog } from "@/lib/analytics/stats";
import { seasonStartYear } from "@/lib/integrations/stats/balldontlie";
import type { GameLogEntry, InjuryInfo, NbaGame, Player } from "@/lib/domain/types";
import { useToday } from "@/lib/store/hooks";
import { useApp } from "@/lib/store/store";

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j.error ?? `Request failed (${r.status})`), { status: r.status, partial: j });
  return j as T;
}

export function StatsProviderPanel() {
  const today = useToday();
  const [configured, setConfigured] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string>();
  const [msg, setMsg] = useState<{ tone: "good" | "bad" | "warn"; lines: string[] }>();
  const scheduleCount = useApp((s) => s.schedule.filter((g) => g.source === "balldontlie").length);

  useEffect(() => {
    fetch("/api/stats/status")
      .then((r) => r.json())
      .then((j) => setConfigured(j.configured))
      .catch(() => setConfigured(false));
  }, []);

  async function syncSchedule(): Promise<number> {
    const r = await fetch(`/api/stats/schedule?start=${addDays(today, -7)}&end=${addDays(today, 28)}`);
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    const games = j.games as NbaGame[];
    const s = useApp.getState();
    // Replace provider games in the window; keep others (CSV) outside it.
    const kept = s.schedule.filter((g) => g.source !== "sample" && !(g.source === "balldontlie" && g.date >= addDays(today, -7) && g.date <= addDays(today, 28)));
    s.setSchedule([...kept, ...games].sort((a, b) => a.date.localeCompare(b.date)));
    return games.length;
  }

  async function syncAll() {
    setBusy(true);
    setMsg(undefined);
    const lines: string[] = [];
    let tone: "good" | "warn" | "bad" = "good";
    try {
      const st = useApp.getState();
      const rostered = new Set(st.teams.flatMap((t) => t.playerIds));
      const all = Object.values(st.players).filter((p) => p.statsSource !== "sample");
      if (all.length === 0) throw new Error("Add players first (Yahoo, CSV or manual) — then sync fills their stats.");
      // Rostered players first so the most important ones finish even if rate-limited.
      all.sort((a, b) => Number(rostered.has(b.id)) - Number(rostered.has(a.id)));

      // 1) Resolve provider ids.
      const ids = new Map<string, number>();
      for (const p of all) if (p.externalIds?.balldontlie) ids.set(p.id, p.externalIds.balldontlie);
      const toResolve = all.filter((p) => !ids.has(p.id));
      const unmatched: string[] = [];
      for (let i = 0; i < toResolve.length; i += 25) {
        setProgress(`Matching players to balldontlie… ${Math.min(i + 25, toResolve.length)}/${toResolve.length}`);
        const batch = toResolve.slice(i, i + 25).map((p) => ({ id: p.id, name: p.name, team: p.nbaTeam }));
        try {
          const r = await postJson<{ matches: Record<string, number>; unmatched: string[] }>("/api/stats/resolve", { players: batch });
          for (const [pid, bid] of Object.entries(r.matches)) ids.set(pid, bid);
          unmatched.push(...r.unmatched);
        } catch (e) {
          const partial = (e as { partial?: { matches?: Record<string, number> } }).partial;
          for (const [pid, bid] of Object.entries(partial?.matches ?? {})) ids.set(pid, bid);
          lines.push(`Stopped matching early: ${(e as Error).message}`);
          tone = "warn";
          break;
        }
      }
      if (unmatched.length) {
        lines.push(`No provider match for: ${unmatched.slice(0, 8).join(", ")}${unmatched.length > 8 ? ` +${unmatched.length - 8} more` : ""}.`);
        tone = "warn";
      }

      // 2) Game logs → windows.
      const season = seasonStartYear(today);
      const bdlIds = [...new Set(ids.values())];
      const logs: Record<number, GameLogEntry[]> = {};
      let logError: string | undefined;
      for (let i = 0; i < bdlIds.length; i += 50) {
        setProgress(`Downloading game logs… ${Math.min(i + 50, bdlIds.length)}/${bdlIds.length} players`);
        try {
          const r = await postJson<{ logs: Record<number, GameLogEntry[]> }>("/api/stats/gamelogs", { ids: bdlIds.slice(i, i + 50), season });
          Object.assign(logs, r.logs);
        } catch (e) {
          logError = (e as Error).message;
          break;
        }
      }
      if (logError) {
        lines.push(`Game logs unavailable: ${logError}`);
        tone = "warn";
      }

      // 3) Injuries.
      let injuries: Record<number, InjuryInfo> = {};
      let injuriesOk = false;
      try {
        setProgress("Checking injury report…");
        for (let i = 0; i < bdlIds.length; i += 100) {
          const r = await postJson<{ injuries: Record<number, InjuryInfo> }>("/api/stats/injuries", { ids: bdlIds.slice(i, i + 100) });
          injuries = { ...injuries, ...r.injuries };
        }
        injuriesOk = true;
      } catch (e) {
        lines.push(`Injury report unavailable: ${(e as Error).message}`);
        tone = "warn";
      }

      // Apply.
      const cur = useApp.getState().players;
      const updated: Player[] = [];
      let withLogs = 0;
      for (const [pid, bid] of ids) {
        const p = cur[pid];
        if (!p) continue;
        const next: Player = { ...p, externalIds: { ...p.externalIds, balldontlie: bid } };
        const log = logs[bid];
        if (log?.length) {
          next.gameLog = log;
          next.stats = windowsFromGameLog(log, today);
          next.statsSource = "balldontlie";
          next.statsUpdatedAt = today;
          withLogs++;
        }
        if (injuriesOk) {
          // Injury list only includes injured players; others are healthy per the provider.
          next.injury = injuries[bid] ?? (p.injury?.source === "yahoo" ? p.injury : { status: "healthy", updatedAt: today, source: "balldontlie" });
        }
        updated.push(next);
      }
      useApp.getState().upsertPlayers(updated);
      lines.unshift(`Updated stats from game logs for ${withLogs} of ${all.length} players.`);

      // 4) Schedule.
      setProgress("Downloading NBA schedule…");
      try {
        const n = await syncSchedule();
        lines.push(`Loaded ${n} NBA games (last 7 days through the next 4 weeks).`);
      } catch (e) {
        lines.push(`Schedule unavailable: ${(e as Error).message}`);
        tone = "warn";
      }
    } catch (e) {
      tone = "bad";
      lines.unshift((e as Error).message);
    } finally {
      setBusy(false);
      setProgress(undefined);
      setMsg({ tone, lines });
    }
  }

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          NBA stats provider
          {configured === undefined ? null : configured ? <Badge tone="good">balldontlie.io</Badge> : <Badge tone="warn">Not configured</Badge>}
        </span>
      }
      subtitle="Game logs (Season/L30/L14/L7 are calculated from them), injury report and NBA schedule. Data provided by balldontlie.io."
    >
      {configured === false ? (
        <div className="space-y-2 text-xs leading-relaxed text-ink-3">
          <p>
            Get an API key at{" "}
            <a className="text-accent underline" href="https://www.balldontlie.io" target="_blank" rel="noreferrer">
              balldontlie.io
            </a>{" "}
            and set <code className="text-ink-2">BALLDONTLIE_API_KEY</code> on the server. The free tier includes the schedule; game logs and injuries
            need the ALL-STAR plan. Without a provider, use CSV game logs or manual entry.
          </p>
        </div>
      ) : configured ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={syncAll} disabled={busy}>
            <RefreshCw size={13} className={busy ? "animate-spin" : undefined} /> {busy ? "Syncing…" : "Sync stats, injuries & schedule"}
          </Button>
          <Button
            onClick={async () => {
              setBusy(true);
              try {
                const n = await syncSchedule();
                setMsg({ tone: "good", lines: [`Loaded ${n} NBA games.`] });
              } catch (e) {
                setMsg({ tone: "bad", lines: [(e as Error).message] });
              } finally {
                setBusy(false);
              }
            }}
            disabled={busy}
          >
            <CalendarDays size={13} /> Schedule only
          </Button>
          <span className="text-xs text-ink-3">{progress ?? (scheduleCount ? `${scheduleCount} provider games loaded` : "")}</span>
        </div>
      ) : (
        <p className="text-xs text-ink-3">Checking…</p>
      )}
      {msg && (
        <Notice tone={msg.tone} className="mt-3">
          <ul className="space-y-0.5">
            {msg.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </Notice>
      )}
    </Card>
  );
}
