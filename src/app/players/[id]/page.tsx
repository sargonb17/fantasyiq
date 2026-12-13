import { Suspense } from "react";
import { PlayerProfile } from "./PlayerProfile";

export default function PlayerPage() {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-surface" />}>
      <PlayerProfile />
    </Suspense>
  );
}
