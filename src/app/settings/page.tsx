"use client";

import { Card, Input, Label, Notice, PageHeader, Select, SourceBadge, cn } from "@/components/ui";
import { ALL_KNOWN_CATEGORIES, DEFAULT_ROSTER_SLOTS, NINE_CAT } from "@/lib/domain/defaults";
import type { CategoryDef, LeagueSettings } from "@/lib/domain/types";
import { useApp } from "@/lib/store/store";

export default function SettingsPage() {
  const s = useApp((st) => st.settings);
  const set = useApp((st) => st.setSettings);
  const teamsEntered = useApp((st) => st.teams.length);

  const toggleCat = (c: CategoryDef) => {
    const has = s.categories.some((x) => x.id === c.id);
    const next = has ? s.categories.filter((x) => x.id !== c.id) : [...s.categories, c];
    const order = ALL_KNOWN_CATEGORIES.map((x) => x.id);
    next.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    set({
      categories: next,
      primaryPriorities: s.primaryPriorities.filter((id) => next.some((x) => x.id === id)),
      secondaryPriorities: s.secondaryPriorities.filter((id) => next.some((x) => x.id === id)),
    });
  };

  const cyclePriority = (id: string) => {
    if (s.primaryPriorities.includes(id))
      set({ primaryPriorities: s.primaryPriorities.filter((x) => x !== id), secondaryPriorities: [...s.secondaryPriorities, id] });
    else if (s.secondaryPriorities.includes(id)) set({ secondaryPriorities: s.secondaryPriorities.filter((x) => x !== id) });
    else set({ primaryPriorities: [...s.primaryPriorities, id] });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="League settings"
        description="Every analyzer uses these settings. When Yahoo is connected, importing your league overwrites categories and roster slots with the league's real settings."
        actions={<SourceBadge source={s.settingsSource} />}
      />
      {s.categories.length !== 9 && s.format !== "roto" && (
        <Notice tone="info">Your league uses {s.categories.length} categories. Analysis adapts automatically.</Notice>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="League">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>League name</Label>
              <Input className="w-full" value={s.name} onChange={(e) => set({ name: e.target.value })} />
            </div>
            <div>
              <Label>Platform</Label>
              <Select className="w-full" value={s.platform} onChange={(e) => set({ platform: e.target.value as LeagueSettings["platform"] })}>
                <option value="yahoo">Yahoo Fantasy Basketball</option>
                <option value="manual">Other / manual</option>
              </Select>
            </div>
            <div>
              <Label>Number of teams</Label>
              <Input
                className="w-full"
                type="number"
                min={2}
                max={30}
                value={s.teamCount}
                onChange={(e) => set({ teamCount: Math.max(2, Math.min(30, Number(e.target.value) || 2)) })}
              />
              {teamsEntered !== s.teamCount && (
                <p className="mt-1 text-[11px] text-ink-3">{teamsEntered} team(s) entered on the League page.</p>
              )}
            </div>
            <div>
              <Label>Format</Label>
              <Select className="w-full" value={s.format} onChange={(e) => set({ format: e.target.value as LeagueSettings["format"] })}>
                <option value="h2h-categories">Head-to-head categories (each category = a win)</option>
                <option value="h2h-most-categories">Head-to-head most categories (one win per week)</option>
                <option value="roto">Rotisserie</option>
              </Select>
            </div>
            <div>
              <Label>Season</Label>
              <Input className="w-full" value={s.season} onChange={(e) => set({ season: e.target.value })} />
            </div>
            <div>
              <Label>Trading philosophy</Label>
              <Select className="w-full" value={s.tradePhilosophy} onChange={(e) => set({ tradePhilosophy: e.target.value as LeagueSettings["tradePhilosophy"] })}>
                <option value="open">Open to trading any player</option>
                <option value="selective">Selective — protect top players</option>
                <option value="untouchable-core">Keep a core untouchable</option>
              </Select>
            </div>
            <div>
              <Label>Weekly games cap</Label>
              <Input
                className="w-full"
                type="number"
                min={0}
                placeholder="None"
                value={s.weeklyGamesCap ?? ""}
                onChange={(e) => set({ weeklyGamesCap: e.target.value ? Number(e.target.value) : undefined })}
              />
            </div>
          </div>
        </Card>

        <Card title="Scoring categories" subtitle="Click to include or exclude. Percentages are calculated from makes and attempts.">
          <div className="flex flex-wrap gap-1.5">
            {ALL_KNOWN_CATEGORIES.map((c) => {
              const on = s.categories.some((x) => x.id === c.id);
              return (
                <button
                  key={c.id}
                  onClick={() => toggleCat(c)}
                  className={cn(
                    "h-7 rounded-md border px-2.5 text-xs font-medium",
                    on ? "border-accent bg-accent-soft text-ink" : "border-line-strong bg-surface-2 text-ink-3 hover:text-ink",
                  )}
                  aria-pressed={on}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
          <button className="mt-3 text-xs text-ink-3 underline hover:text-ink" onClick={() => set({ categories: NINE_CAT })}>
            Reset to standard 9-cat
          </button>

          <div className="mt-5">
            <Label>Category priorities</Label>
            <p className="mb-2 text-xs text-ink-3">Click to cycle: primary → secondary → none. Priorities weight trade and waiver recommendations.</p>
            <div className="flex flex-wrap gap-1.5">
              {s.categories.map((c) => {
                const p = s.primaryPriorities.includes(c.id) ? "primary" : s.secondaryPriorities.includes(c.id) ? "secondary" : "none";
                return (
                  <button
                    key={c.id}
                    onClick={() => cyclePriority(c.id)}
                    className={cn(
                      "h-7 rounded-md border px-2.5 text-xs font-medium",
                      p === "primary" && "border-accent bg-accent text-white",
                      p === "secondary" && "border-accent bg-accent-soft text-ink",
                      p === "none" && "border-line-strong bg-surface-2 text-ink-3",
                    )}
                  >
                    {c.label}
                    {p !== "none" && <span className="ml-1 text-[10px] opacity-80">{p === "primary" ? "1°" : "2°"}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </Card>

        <Card title="Roster slots" subtitle="Active slots count toward weekly production; bench and IL do not." className="lg:col-span-2">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 lg:grid-cols-10">
            {s.rosterSlots.map((slot, i) => (
              <div key={slot.slot}>
                <Label>
                  {slot.slot}
                  <span className="ml-1 normal-case text-ink-3">{slot.eligible === "any" ? "any" : slot.eligible.join("/")}</span>
                </Label>
                <Input
                  className="w-full"
                  type="number"
                  min={0}
                  max={10}
                  value={slot.count}
                  onChange={(e) => {
                    const next = s.rosterSlots.map((x, j) => (j === i ? { ...x, count: Math.max(0, Math.min(10, Number(e.target.value) || 0)) } : x));
                    set({ rosterSlots: next });
                  }}
                />
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-4 text-xs text-ink-3">
            <span>
              Total roster: {s.rosterSlots.reduce((n, r) => n + r.count, 0)} · Active: {s.rosterSlots.filter((r) => r.active).reduce((n, r) => n + r.count, 0)}
            </span>
            <button className="underline hover:text-ink" onClick={() => set({ rosterSlots: DEFAULT_ROSTER_SLOTS })}>
              Reset to Yahoo default
            </button>
          </div>
        </Card>
      </div>
    </div>
  );
}
