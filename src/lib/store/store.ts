"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { DEFAULT_SETTINGS } from "@/lib/domain/defaults";
import { generateSampleLeague } from "@/lib/domain/sample";
import type {
  Briefing,
  FantasyTeam,
  LeagueSettings,
  Matchup,
  NbaGame,
  Player,
  StandingRow,
} from "@/lib/domain/types";
import type { LeagueData, ModelWindow } from "@/lib/analytics/model";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  at: string;
}

export interface AppState extends LeagueData {
  window: ModelWindow;
  briefing?: Briefing;
  chat: ChatMessage[];
  /** Untouchable players excluded from trade finder suggestions. */
  untouchable: string[];
  lastYahooSync?: string;

  setWindow: (w: ModelWindow) => void;
  setSettings: (patch: Partial<LeagueSettings>) => void;
  upsertPlayers: (players: Player[]) => void;
  updatePlayer: (id: string, patch: Partial<Player>) => void;
  removePlayer: (id: string) => void;
  addTeam: (team: Omit<FantasyTeam, "id"> & { id?: string }) => string;
  updateTeam: (id: string, patch: Partial<FantasyTeam>) => void;
  removeTeam: (id: string) => void;
  setMyTeam: (id: string) => void;
  /** Move a player to a team (or to free agency with `null`). */
  assignPlayer: (playerId: string, teamId: string | null) => void;
  setStandings: (rows: StandingRow[]) => void;
  setMatchup: (m: Matchup | undefined) => void;
  setSchedule: (games: NbaGame[]) => void;
  mergeSchedule: (games: NbaGame[]) => void;
  setBriefing: (b: Briefing | undefined) => void;
  setChat: (c: ChatMessage[]) => void;
  toggleUntouchable: (id: string) => void;
  importLeague: (data: Partial<LeagueData> & { lastYahooSync?: string }) => void;
  loadSample: () => void;
  resetAll: () => void;
}

export function newId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

const initialData = (): LeagueData & { untouchable: string[]; chat: ChatMessage[] } => ({
  settings: DEFAULT_SETTINGS,
  players: {},
  teams: [{ id: "team-mine", name: "My Team", manager: "You", playerIds: [], isMine: true }],
  standings: [],
  matchup: undefined,
  schedule: [],
  untouchable: [],
  chat: [],
});

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      ...initialData(),
      window: "season",
      setWindow: (window) => set({ window }),
      setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
      upsertPlayers: (players) =>
        set((s) => {
          const next = { ...s.players };
          for (const p of players) next[p.id] = { ...next[p.id], ...p };
          return { players: next };
        }),
      updatePlayer: (id, patch) =>
        set((s) => (s.players[id] ? { players: { ...s.players, [id]: { ...s.players[id], ...patch } } } : {})),
      removePlayer: (id) =>
        set((s) => {
          const next = { ...s.players };
          delete next[id];
          return {
            players: next,
            teams: s.teams.map((t) => ({ ...t, playerIds: t.playerIds.filter((p) => p !== id) })),
            untouchable: s.untouchable.filter((u) => u !== id),
          };
        }),
      addTeam: (team) => {
        const id = team.id ?? newId("team");
        set((s) => ({ teams: [...s.teams, { ...team, id }] }));
        return id;
      },
      updateTeam: (id, patch) => set((s) => ({ teams: s.teams.map((t) => (t.id === id ? { ...t, ...patch } : t)) })),
      removeTeam: (id) =>
        set((s) => ({
          teams: s.teams.filter((t) => t.id !== id),
          standings: s.standings.filter((r) => r.teamId !== id),
        })),
      setMyTeam: (id) => set((s) => ({ teams: s.teams.map((t) => ({ ...t, isMine: t.id === id })) })),
      assignPlayer: (playerId, teamId) =>
        set((s) => ({
          teams: s.teams.map((t) => {
            const without = t.playerIds.filter((p) => p !== playerId);
            return t.id === teamId ? { ...t, playerIds: [...without, playerId] } : { ...t, playerIds: without };
          }),
        })),
      setStandings: (standings) => set({ standings }),
      setMatchup: (matchup) => set({ matchup }),
      setSchedule: (schedule) => set({ schedule }),
      mergeSchedule: (games) =>
        set((s) => {
          const byId = new Map(s.schedule.map((g) => [g.id, g]));
          for (const g of games) byId.set(g.id, g);
          return { schedule: [...byId.values()].sort((a, b) => a.date.localeCompare(b.date)) };
        }),
      setBriefing: (briefing) => set({ briefing }),
      setChat: (chat) => set({ chat }),
      toggleUntouchable: (id) =>
        set((s) => ({
          untouchable: s.untouchable.includes(id) ? s.untouchable.filter((u) => u !== id) : [...s.untouchable, id],
        })),
      importLeague: (data) => set((s) => ({ ...s, ...data, briefing: undefined })),
      loadSample: () => {
        const sample = generateSampleLeague();
        set({ ...sample, untouchable: [], briefing: undefined, chat: [] });
      },
      resetAll: () => set({ ...initialData(), briefing: undefined, lastYahooSync: undefined }),
    }),
    {
      name: "fantasyiq-v1",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        settings: s.settings,
        players: s.players,
        teams: s.teams,
        standings: s.standings,
        matchup: s.matchup,
        schedule: s.schedule,
        window: s.window,
        briefing: s.briefing,
        chat: s.chat,
        untouchable: s.untouchable,
        lastYahooSync: s.lastYahooSync,
      }),
    },
  ),
);

export function selectLeagueData(s: AppState): LeagueData {
  return {
    settings: s.settings,
    players: s.players,
    teams: s.teams,
    standings: s.standings,
    matchup: s.matchup,
    schedule: s.schedule,
  };
}

export function isSampleMode(s: Pick<AppState, "settings">) {
  return s.settings.settingsSource === "sample";
}

/** Serialize everything for a backup file. */
export function exportBackup(): string {
  const s = useApp.getState();
  return JSON.stringify(
    {
      app: "fantasyiq",
      version: 1,
      exportedAt: new Date().toISOString(),
      data: {
        settings: s.settings,
        players: s.players,
        teams: s.teams,
        standings: s.standings,
        matchup: s.matchup,
        schedule: s.schedule,
        untouchable: s.untouchable,
      },
    },
    null,
    2,
  );
}

export function importBackup(json: string) {
  const parsed = JSON.parse(json);
  if (parsed?.app !== "fantasyiq" || !parsed.data?.settings) throw new Error("Not a FantasyIQ backup file.");
  useApp.getState().importLeague(parsed.data);
}

export type { LeagueData };
