"use client";

import { useEffect, useState } from "react";
import { Link2, LogOut, RefreshCw } from "lucide-react";
import { Badge, Button, Card, Label, Notice, Select } from "@/components/ui";
import type { FantasyTeam, LeagueSettings, Matchup, Player, StandingRow } from "@/lib/domain/types";
import { isSampleMode, useApp } from "@/lib/store/store";

interface Status {
  configured: boolean;
  connected: boolean;
}
interface LeagueSummary {
  key: string;
  name: string;
  season: string;
  numTeams: number;
  scoringType: string;
}
interface ImportPayload {
  settings: {
    name: string;
    numTeams: number;
    format: LeagueSettings["format"];
    categories: LeagueSettings["categories"];
    rosterSlots: LeagueSettings["rosterSlots"];
    season: string;
  };
  teams: FantasyTeam[];
  players: Player[];
  standings: StandingRow[];
  matchup: Matchup | null;
  myTeamFound: boolean;
  warnings: string[];
}

const RESULT_MESSAGES: Record<string, { tone: "good" | "bad" | "warn"; text: string }> = {
  connected: { tone: "good", text: "Yahoo account connected. Choose a league to import." },
  denied: { tone: "warn", text: "Yahoo authorization was cancelled." },
  "state-mismatch": { tone: "bad", text: "Yahoo sign-in could not be verified (state mismatch). Please try again." },
  "token-error": { tone: "bad", text: "Yahoo sign-in failed while exchanging the authorization code. Check the client ID, secret and redirect URI." },
  "not-configured": { tone: "bad", text: "Yahoo is not configured on the server." },
};

/** Merge an import into the store, keeping provider stats that are richer than Yahoo's. */
export function mergeYahooImport(payload: ImportPayload) {
  const s = useApp.getState();
  const startFresh = isSampleMode(s);
  const existing = startFresh ? {} : s.players;
  const players: Record<string, Player> = { ...existing };
  for (const p of payload.players) {
    const prev = existing[p.id];
    const keepStats = prev?.statsSource === "balldontlie" || prev?.statsSource === "csv" || prev?.statsSource === "manual";
    players[p.id] = {
      ...prev,
      ...p,
      stats: keepStats ? prev!.stats : Object.keys(p.stats).length ? p.stats : prev?.stats ?? {},
      statsSource: keepStats ? prev!.statsSource : Object.keys(p.stats).length ? "yahoo" : prev?.statsSource,
      statsUpdatedAt: keepStats ? prev!.statsUpdatedAt : p.statsUpdatedAt ?? prev?.statsUpdatedAt,
      gameLog: prev?.gameLog,
      externalIds: { ...prev?.externalIds, ...p.externalIds },
    };
  }
  const cats = payload.settings.categories.length ? payload.settings.categories : s.settings.categories;
  s.importLeague({
    settings: {
      ...s.settings,
      name: payload.settings.name,
      platform: "yahoo",
      teamCount: payload.settings.numTeams || payload.teams.length,
      format: payload.settings.format,
      categories: cats,
      rosterSlots: payload.settings.rosterSlots.length ? payload.settings.rosterSlots : s.settings.rosterSlots,
      season: payload.settings.season,
      settingsSource: "yahoo",
      primaryPriorities: s.settings.primaryPriorities.filter((id) => cats.some((c) => c.id === id)),
      secondaryPriorities: s.settings.secondaryPriorities.filter((id) => cats.some((c) => c.id === id)),
    },
    players,
    teams: payload.teams.length ? payload.teams : s.teams,
    standings: payload.standings,
    matchup: payload.matchup ?? undefined,
    schedule: startFresh ? [] : s.schedule,
    lastYahooSync: new Date().toISOString(),
    ...(startFresh ? { untouchable: [], chat: [] } : {}),
  });
}

export function YahooPanel() {
  const [status, setStatus] = useState<Status>();
  const [leagues, setLeagues] = useState<LeagueSummary[]>();
  const [league, setLeague] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "good" | "bad" | "warn"; text: string; extra?: string[] } | undefined>(() => {
    if (typeof window === "undefined") return undefined;
    const r = new URLSearchParams(window.location.search).get("yahoo");
    return r ? RESULT_MESSAGES[r] : undefined;
  });
  const leagueKey = useApp((s) => s.settings.yahooLeagueKey);
  const setSettings = useApp((s) => s.setSettings);
  const lastSync = useApp((s) => s.lastYahooSync);

  useEffect(() => {
    fetch("/api/yahoo/status")
      .then((x) => x.json())
      .then(setStatus)
      .catch(() => setStatus({ configured: false, connected: false }));
  }, []);

  useEffect(() => {
    if (!status?.connected) return;
    fetch("/api/yahoo/leagues")
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        setLeagues(j.leagues);
        setLeague(leagueKey ?? j.leagues[0]?.key ?? "");
      })
      .catch((e) => setMsg({ tone: "bad", text: `Could not list Yahoo leagues: ${e.message}` }));
  }, [status?.connected, leagueKey]);

  async function runImport() {
    if (!league) return;
    setBusy(true);
    setMsg(undefined);
    try {
      const r = await fetch(`/api/yahoo/import?league=${encodeURIComponent(league)}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? `Import failed (${r.status})`);
      mergeYahooImport(j as ImportPayload);
      setSettings({ yahooLeagueKey: league });
      setMsg({
        tone: j.myTeamFound ? "good" : "warn",
        text: `Imported ${j.teams.length} teams, ${j.players.length} players${j.matchup ? " and the current matchup" : ""}.${j.myTeamFound ? "" : " Your team could not be identified; set it on the League page."}`,
        extra: j.warnings,
      });
    } catch (e) {
      setMsg({ tone: "bad", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          Yahoo Fantasy Sports
          {status && (status.connected ? <Badge tone="good">Connected</Badge> : status.configured ? <Badge>Not connected</Badge> : <Badge tone="warn">Not configured</Badge>)}
        </span>
      }
      subtitle="Official Yahoo Fantasy API via OAuth 2.0. Tokens are encrypted in an httpOnly cookie; credentials stay on the server."
    >
      {!status ? (
        <p className="text-xs text-ink-3">Checking…</p>
      ) : !status.configured ? (
        <div className="space-y-2 text-xs leading-relaxed text-ink-3">
          <p>
            To enable Yahoo import, create an app at{" "}
            <a className="text-accent underline" href="https://developer.yahoo.com/apps/create/" target="_blank" rel="noreferrer">
              developer.yahoo.com/apps
            </a>{" "}
            with <strong className="text-ink-2">Fantasy Sports — Read</strong> permission and set these server environment variables:
          </p>
          <pre className="overflow-x-auto rounded-md bg-surface-2 p-2 font-mono text-[11px] text-ink-2">
{`YAHOO_CLIENT_ID=...
YAHOO_CLIENT_SECRET=...
YAHOO_REDIRECT_URI=https://<your-domain>/api/yahoo/callback
SESSION_SECRET=<random string, 32+ characters>`}
          </pre>
          <p>Yahoo requires an HTTPS redirect URI. Until access is set up, use CSV import or manual entry below — every feature works without Yahoo.</p>
        </div>
      ) : !status.connected ? (
        <div className="flex flex-wrap items-center gap-3">
          {/* Full-page navigation to the OAuth route handler (not a client-side page). */}
          <a
            href="/api/yahoo/login"
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-medium text-white transition-colors hover:bg-[#4a9af0]"
          >
            <Link2 size={14} /> Connect Yahoo account
          </a>
          <span className="text-xs text-ink-3">You&apos;ll sign in on Yahoo and be sent back here. FantasyIQ only requests read access.</span>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[260px]">
              <Label>League</Label>
              <Select className="w-full" value={league} onChange={(e) => setLeague(e.target.value)} disabled={!leagues?.length}>
                {!leagues && <option>Loading leagues…</option>}
                {leagues?.length === 0 && <option value="">No NBA leagues found on this account</option>}
                {leagues?.map((l) => (
                  <option key={l.key} value={l.key}>
                    {l.name} · {l.season} · {l.numTeams} teams
                  </option>
                ))}
              </Select>
            </div>
            <Button variant="primary" onClick={runImport} disabled={busy || !league}>
              <RefreshCw size={13} className={busy ? "animate-spin" : undefined} /> {busy ? "Importing…" : leagueKey === league ? "Re-sync league" : "Import league"}
            </Button>
            <Button
              variant="ghost"
              onClick={async () => {
                await fetch("/api/yahoo/logout", { method: "POST" });
                setStatus({ configured: true, connected: false });
                setLeagues(undefined);
              }}
            >
              <LogOut size={13} /> Disconnect
            </Button>
          </div>
          <p className="text-xs text-ink-3">
            Imports league settings (categories, roster slots), all teams and rosters, standings, your current matchup, top available players and
            Yahoo-reported stats. {lastSync && `Last sync: ${new Date(lastSync).toLocaleString()}.`}
          </p>
        </div>
      )}
      {msg && (
        <Notice tone={msg.tone} className="mt-3">
          {msg.text}
          {msg.extra?.length ? (
            <ul className="mt-1 list-disc pl-4">
              {msg.extra.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          ) : null}
        </Notice>
      )}
    </Card>
  );
}
