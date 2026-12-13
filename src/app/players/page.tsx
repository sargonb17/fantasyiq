"use client";

import { useMemo, useState } from "react";
import { StatTable, type Column } from "@/components/player/StatTable";
import { ButtonLink, Card, EmptyState, Input, PageHeader, Segmented, Select } from "@/components/ui";
import { useModel } from "@/lib/store/hooks";
import { POSITIONS, type Position } from "@/lib/domain/types";

export default function PlayersPage() {
  const model = useModel();
  const { teams, players } = model.data;
  const [q, setQ] = useState("");
  const [owner, setOwner] = useState("all");
  const [pos, setPos] = useState<Position | "all">("all");
  const [mode, setMode] = useState<"stats" | "z">("stats");

  const ownerOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of teams) for (const id of t.playerIds) m.set(id, t.name);
    return m;
  }, [teams]);

  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return Object.values(players).filter((p) => {
      if (ql && !p.name.toLowerCase().includes(ql) && !p.nbaTeam.toLowerCase().includes(ql)) return false;
      if (pos !== "all" && !p.positions.includes(pos)) return false;
      if (owner === "fa") return !ownerOf.has(p.id);
      if (owner !== "all") return teams.find((t) => t.id === owner)?.playerIds.includes(p.id);
      return true;
    });
  }, [players, q, pos, owner, ownerOf, teams]);

  const ownerCol: Column[] = useMemo(
    () => [{ key: "owner", label: "Fantasy team", render: (p) => <span className="text-ink-3">{ownerOf.get(p.id) ?? "Free agent"}</span> }],
    [ownerOf],
  );

  return (
    <div className="space-y-4">
      <PageHeader title="Players" description="Every player in your data. Click a name for the full profile, game log and trends." />
      <Card bodyClassName="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <Input placeholder="Search name or NBA team" value={q} onChange={(e) => setQ(e.target.value)} className="w-56" />
          <Select value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="all">All players</option>
            <option value="fa">Free agents</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
          <Select value={pos} onChange={(e) => setPos(e.target.value as Position | "all")}>
            <option value="all">All positions</option>
            {POSITIONS.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
          <div className="ml-auto">
            <Segmented value={mode} onChange={setMode} options={[{ value: "stats", label: "Per game" }, { value: "z", label: "Z-scores" }]} />
          </div>
        </div>
        <div className="max-h-[70vh] overflow-auto">
          <StatTable
            players={list}
            model={model}
            mode={mode}
            extraColumns={ownerCol}
            empty={
              <div className="p-4">
                <EmptyState title="No players match" action={<ButtonLink href="/data">Add players</ButtonLink>} />
              </div>
            }
          />
        </div>
        <div className="border-t border-line px-3 py-2 text-[11px] text-ink-3">{list.length} players</div>
      </Card>
    </div>
  );
}
