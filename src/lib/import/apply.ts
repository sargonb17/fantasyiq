import type { FantasyTeam, Player } from "@/lib/domain/types";
import type { PlayerImportRow } from "./csv";
import { normalizeName } from "./csv";

export interface ApplyResult {
  players: Record<string, Player>;
  teams: FantasyTeam[];
  added: number;
  updated: number;
  teamsCreated: string[];
}

/** Find an existing player matching by name (and team when both known). */
export function matchPlayer(players: Record<string, Player>, name: string, team?: string): Player | undefined {
  const key = normalizeName(name);
  const candidates = Object.values(players).filter((p) => normalizeName(p.name) === key);
  if (candidates.length <= 1) return candidates[0];
  return candidates.find((p) => p.nbaTeam === team) ?? candidates[0];
}

/**
 * Merge imported rows into league state. Existing players keep their id and
 * any fields the CSV doesn't provide. Fantasy team names are matched
 * case-insensitively; unknown names create new teams.
 */
export function applyPlayerImport(
  current: { players: Record<string, Player>; teams: FantasyTeam[] },
  rows: PlayerImportRow[],
  opts: { assignAllTo?: string | null } = {},
): ApplyResult {
  const players = { ...current.players };
  let teams = current.teams.map((t) => ({ ...t, playerIds: [...t.playerIds] }));
  let added = 0;
  let updated = 0;
  const teamsCreated: string[] = [];

  const findTeam = (name: string) => {
    const n = name.trim().toLowerCase();
    return teams.find((t) => t.name.trim().toLowerCase() === n || t.manager?.trim().toLowerCase() === n);
  };

  for (const row of rows) {
    const existing = matchPlayer(players, row.player.name, row.player.nbaTeam);
    let id: string;
    if (existing) {
      id = existing.id;
      players[id] = {
        ...existing,
        ...row.player,
        id,
        nbaTeam: row.player.nbaTeam === "FA" ? existing.nbaTeam : row.player.nbaTeam,
        stats: { ...existing.stats, ...row.player.stats },
        injury: row.player.injury ?? existing.injury,
        gameLog: existing.gameLog,
        externalIds: existing.externalIds,
      };
      updated++;
    } else {
      id = row.player.id;
      let n = 2;
      while (players[id]) id = `${row.player.id}-${n++}`;
      players[id] = { ...row.player, id };
      added++;
    }

    const target = opts.assignAllTo !== undefined ? opts.assignAllTo : row.fantasyTeam;
    if (target === undefined) continue; // leave assignment unchanged
    teams = teams.map((t) => ({ ...t, playerIds: t.playerIds.filter((p) => p !== id) }));
    if (target === null) continue; // free agent
    let team = teams.find((t) => t.id === target) ?? findTeam(target);
    if (!team) {
      team = { id: `team-${Math.random().toString(36).slice(2, 9)}`, name: target, playerIds: [], isMine: false };
      teams.push(team);
      teamsCreated.push(target);
    }
    team.playerIds.push(id);
  }
  return { players, teams, added, updated, teamsCreated };
}
