"use client";

import Link from "next/link";
import { InjuryBadge } from "@/components/ui";
import type { Player } from "@/lib/domain/types";

export function PlayerLink({ player, sub = true }: { player: Player; sub?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Avatar name={player.name} />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <Link href={`/players/${encodeURIComponent(player.id)}`} className="truncate font-medium text-ink hover:text-accent">
            {player.name}
          </Link>
          <InjuryBadge injury={player.injury} />
        </div>
        {sub && (
          <div className="text-[11px] text-ink-3">
            {player.nbaTeam} · {player.positions.join("/")}
          </div>
        )}
      </div>
    </div>
  );
}

export function Avatar({ name, size = 26 }: { name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .map((s) => s[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full text-[10px] font-semibold text-white/90"
      style={{ width: size, height: size, background: `hsl(${h} 25% 24%)`, border: "1px solid #ffffff14" }}
      aria-hidden
    >
      {initials}
    </span>
  );
}
