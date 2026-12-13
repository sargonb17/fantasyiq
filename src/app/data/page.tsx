"use client";

import { useRef, useState } from "react";
import { Download, FileUp, FlaskConical, Trash2, UserPlus } from "lucide-react";
import { StatsProviderPanel } from "@/components/data/StatsProviderPanel";
import { YahooPanel } from "@/components/data/YahooPanel";
import { PlayerForm } from "@/components/player/PlayerForm";
import { Badge, Button, Card, Label, Notice, PageHeader, Segmented, Select } from "@/components/ui";
import { useToday } from "@/lib/store/hooks";
import { exportBackup, importBackup, isSampleMode, newId, useApp } from "@/lib/store/store";
import {
  applyGameLog,
  GAMELOG_CSV_TEMPLATE,
  parseGameLogCsv,
  parsePlayersCsv,
  parseScheduleCsv,
  PLAYER_CSV_TEMPLATE,
  SCHEDULE_CSV_TEMPLATE,
  slugId,
  type ImportIssue,
  type PlayerImportResult,
} from "@/lib/import/csv";
import { applyPlayerImport, matchPlayer } from "@/lib/import/apply";
import type { NbaGame, Player } from "@/lib/domain/types";

function download(name: string, text: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type CsvKind = "players" | "gamelogs" | "schedule";

function CsvImport() {
  const today = useToday();
  const teams = useApp((s) => s.teams);
  const [kind, setKind] = useState<CsvKind>("players");
  const [text, setText] = useState("");
  const [assign, setAssign] = useState<string>("__csv");
  const [result, setResult] = useState<{ ok: string; issues: ImportIssue[] } | undefined>();
  const [preview, setPreview] = useState<PlayerImportResult | { count: number; players?: number; issues: ImportIssue[] } | undefined>();
  const fileRef = useRef<HTMLInputElement>(null);

  function runPreview(t = text) {
    setResult(undefined);
    if (!t.trim()) return setPreview(undefined);
    if (kind === "players") setPreview(parsePlayersCsv(t, today));
    else if (kind === "gamelogs") {
      const r = parseGameLogCsv(t);
      setPreview({ count: [...r.byPlayer.values()].reduce((s, p) => s + p.games.length, 0), players: r.byPlayer.size, issues: r.issues });
    } else {
      const r = parseScheduleCsv(t);
      setPreview({ count: r.games.length, issues: r.issues });
    }
  }

  function runImport() {
    const s = useApp.getState();
    if (kind === "players") {
      const parsed = parsePlayersCsv(text, today);
      const assignAllTo = assign === "__csv" ? undefined : assign === "__fa" ? null : assign;
      const r = applyPlayerImport({ players: s.players, teams: s.teams }, parsed.rows, { assignAllTo });
      s.importLeague({ players: r.players, teams: r.teams });
      setResult({
        ok: `Imported ${r.added} new and updated ${r.updated} existing players.${r.teamsCreated.length ? ` Created teams: ${r.teamsCreated.join(", ")}.` : ""}`,
        issues: parsed.issues,
      });
    } else if (kind === "gamelogs") {
      const parsed = parseGameLogCsv(text);
      const next = { ...s.players };
      let matched = 0;
      let created = 0;
      for (const rec of parsed.byPlayer.values()) {
        let p: Player | undefined = matchPlayer(next, rec.name, rec.team);
        if (!p) {
          const id = slugId(rec.name, rec.team ?? "fa");
          p = { id, name: rec.name, nbaTeam: rec.team ?? "FA", positions: ["SF"], stats: {} };
          created++;
        } else matched++;
        next[p.id] = applyGameLog(p, rec.games, today);
      }
      s.importLeague({ players: next });
      setResult({
        ok: `Updated game logs for ${matched} existing players${created ? ` and created ${created} new free-agent players (set their positions on their profile)` : ""}. Season/L7/L14/L30 averages were recalculated from the logs.`,
        issues: parsed.issues,
      });
    } else {
      const parsed = parseScheduleCsv(text);
      s.mergeSchedule(parsed.games as NbaGame[]);
      setResult({ ok: `Added ${parsed.games.length} games to the schedule.`, issues: parsed.issues });
    }
    setPreview(undefined);
    setText("");
  }

  const templates: Record<CsvKind, [string, string]> = {
    players: ["fantasyiq-players-template.csv", PLAYER_CSV_TEMPLATE],
    gamelogs: ["fantasyiq-gamelogs-template.csv", GAMELOG_CSV_TEMPLATE],
    schedule: ["fantasyiq-schedule-template.csv", SCHEDULE_CSV_TEMPLATE],
  };

  return (
    <Card
      title="CSV import"
      subtitle="Works without Yahoo. Headers are matched flexibly (e.g. 3PM / 3PTM, TO / TOV, FG% or FGM+FGA)."
      action={
        <Button size="sm" variant="ghost" onClick={() => download(...templates[kind])}>
          <Download size={12} /> Template
        </Button>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Segmented
          value={kind}
          onChange={(k) => {
            setKind(k);
            setPreview(undefined);
            setResult(undefined);
          }}
          options={[
            { value: "players", label: "Rosters & stats" },
            { value: "gamelogs", label: "Game logs" },
            { value: "schedule", label: "NBA schedule" },
          ]}
        />
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const t = await f.text();
            setText(t);
            runPreview(t);
            e.target.value = "";
          }}
        />
        <Button size="sm" onClick={() => fileRef.current?.click()}>
          <FileUp size={12} /> Choose file
        </Button>
      </div>
      <p className="mb-2 text-xs text-ink-3">
        {kind === "players" &&
          "One row per player. Unprefixed stat columns are season per-game averages; prefix with L7_, L14_ or L30_ for recent windows. Optional Owner column assigns players to fantasy teams (FA = free agent)."}
        {kind === "gamelogs" &&
          "One row per player per game. FantasyIQ recalculates Season, L30, L14 and L7 averages from the logs. Prefix the opponent with @ for away games."}
        {kind === "schedule" && "One row per game with Date, Away and Home team abbreviations. Used for games remaining and streaming."}
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => runPreview()}
        placeholder="…or paste CSV here"
        className="h-32 w-full rounded-md border border-line-strong bg-surface-2 p-2 font-mono text-[11px] text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none"
      />
      {kind === "players" && (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div>
            <Label>Assign players to</Label>
            <Select value={assign} onChange={(e) => setAssign(e.target.value)}>
              <option value="__csv">Use the Owner column (or leave unchanged)</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.isMine ? " (my team)" : ""}
                </option>
              ))}
              <option value="__fa">Free agents</option>
            </Select>
          </div>
        </div>
      )}
      <div className="mt-3 flex items-center gap-2">
        <Button variant="secondary" onClick={() => runPreview()} disabled={!text.trim()}>
          Preview
        </Button>
        <Button variant="primary" onClick={runImport} disabled={!text.trim()}>
          Import
        </Button>
      </div>
      {preview && (
        <div className="mt-3 space-y-2">
          {"rows" in preview ? (
            <Notice tone="info">
              {preview.rows.length} player rows · windows detected: {preview.detectedWindows.join(", ") || "none"} ·{" "}
              {preview.rows.filter((r) => r.fantasyTeam).length} assigned to teams, {preview.rows.filter((r) => r.fantasyTeam === null).length} free agents
            </Notice>
          ) : (
            <Notice tone="info">
              {preview.count} rows{preview.players !== undefined ? ` for ${preview.players} players` : ""} ready to import.
            </Notice>
          )}
          {preview.issues.length > 0 && <IssueList issues={preview.issues} />}
        </div>
      )}
      {result && (
        <div className="mt-3 space-y-2">
          <Notice tone="good">{result.ok}</Notice>
          {result.issues.length > 0 && <IssueList issues={result.issues} />}
        </div>
      )}
    </Card>
  );
}

function IssueList({ issues }: { issues: ImportIssue[] }) {
  return (
    <Notice tone="warn">
      <ul className="space-y-0.5">
        {issues.slice(0, 8).map((i, k) => (
          <li key={k}>
            Row {i.row}: {i.message}
          </li>
        ))}
        {issues.length > 8 && <li>…and {issues.length - 8} more</li>}
      </ul>
    </Notice>
  );
}

function ManualEntry() {
  const teams = useApp((s) => s.teams);
  const upsert = useApp((s) => s.upsertPlayers);
  const assignPlayer = useApp((s) => s.assignPlayer);
  const today = useToday();
  const [teamId, setTeamId] = useState<string>(() => teams.find((t) => t.isMine)?.id ?? "");
  const [done, setDone] = useState<string>();
  const [formKey, setFormKey] = useState(0);
  return (
    <Card title="Add a player manually" subtitle="For quick roster entry, or players a provider doesn't cover.">
      <PlayerForm
        key={formKey}
        submitLabel="Add player"
        extra={
          <div className="max-w-xs">
            <Label>Fantasy team</Label>
            <Select value={teamId} onChange={(e) => setTeamId(e.target.value)} className="w-full">
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.isMine ? " (my team)" : ""}
                </option>
              ))}
              <option value="">Free agent</option>
            </Select>
          </div>
        }
        onSubmit={(v) => {
          const id = newId("p");
          upsert([
            {
              id,
              name: v.name,
              nbaTeam: v.nbaTeam,
              positions: v.positions,
              injury: { status: v.injuryStatus, note: v.injuryNote || undefined, updatedAt: today, source: "manual" },
              stats: v.stats,
              statsSource: Object.keys(v.stats).length ? "manual" : undefined,
              statsUpdatedAt: today,
            },
          ]);
          if (teamId) assignPlayer(id, teamId);
          setDone(`${v.name} added${teamId ? ` to ${teams.find((t) => t.id === teamId)?.name}` : " as a free agent"}.`);
          setFormKey((k) => k + 1);
        }}
      />
      {done && (
        <Notice tone="good" className="mt-3">
          {done}
        </Notice>
      )}
    </Card>
  );
}

function Backup() {
  const loadSample = useApp((s) => s.loadSample);
  const resetAll = useApp((s) => s.resetAll);
  const sample = useApp(isSampleMode);
  const [msg, setMsg] = useState<{ tone: "good" | "bad"; text: string }>();
  const [confirm, setConfirm] = useState<"reset" | "sample" | undefined>();
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <Card title="Backup, sample data & reset" subtitle="Your data lives in this browser. Export a backup to move it or keep it safe.">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => download(`fantasyiq-backup-${new Date().toISOString().slice(0, 10)}.json`, exportBackup(), "application/json")}>
          <Download size={13} /> Export backup
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              importBackup(await f.text());
              setMsg({ tone: "good", text: "Backup restored." });
            } catch (err) {
              setMsg({ tone: "bad", text: err instanceof Error ? err.message : "Could not read backup." });
            }
            e.target.value = "";
          }}
        />
        <Button onClick={() => fileRef.current?.click()}>
          <FileUp size={13} /> Restore backup
        </Button>
        {confirm === "sample" ? (
          <>
            <Button variant="danger" onClick={() => { loadSample(); setConfirm(undefined); setMsg({ tone: "good", text: "Sample league loaded (fictional data)." }); }}>
              Replace my data with sample
            </Button>
            <Button variant="ghost" onClick={() => setConfirm(undefined)}>Cancel</Button>
          </>
        ) : (
          <Button onClick={() => setConfirm("sample")}>
            <FlaskConical size={13} /> Load sample league
          </Button>
        )}
        {confirm === "reset" ? (
          <>
            <Button variant="danger" onClick={() => { resetAll(); setConfirm(undefined); setMsg({ tone: "good", text: "All data cleared." }); }}>
              Yes, delete everything
            </Button>
            <Button variant="ghost" onClick={() => setConfirm(undefined)}>Cancel</Button>
          </>
        ) : (
          <Button variant="danger" onClick={() => setConfirm("reset")}>
            <Trash2 size={13} /> Clear all data
          </Button>
        )}
      </div>
      {sample && (
        <p className="mt-3 text-xs text-ink-3">
          <Badge tone="sample">Sample</Badge> Currently showing fictional sample data. Importing from Yahoo or CSV adds to it; clear all data first for a clean start.
        </p>
      )}
      {msg && (
        <Notice tone={msg.tone} className="mt-3">
          {msg.text}
        </Notice>
      )}
    </Card>
  );
}

export default function DataPage() {
  return (
    <div className="space-y-4">
      <PageHeader
        title="Data & Imports"
        description="Connect Yahoo and an NBA stats provider, or enter data yourself. Every stat in FantasyIQ shows where it came from."
      />
      <div id="yahoo">
        <YahooPanel />
      </div>
      <div id="stats">
        <StatsProviderPanel />
      </div>
      <div id="csv">
        <CsvImport />
      </div>
      <div id="manual">
        <ManualEntry />
      </div>
      <div className="flex items-center gap-2 text-xs text-ink-3">
        <UserPlus size={13} /> To edit an existing player&apos;s stats or injury status, open their profile from the Players page.
      </div>
      <Backup />
    </div>
  );
}
