"use client";

import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { LeagueModel, type ModelWindow } from "@/lib/analytics/model";
import { selectLeagueData, useApp } from "./store";

/** True once persisted state has been loaded from localStorage (avoids SSR mismatches). */
export function useHydrated() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    const done = () => setHydrated(true);
    if (useApp.persist.hasHydrated()) done();
    const unsub = useApp.persist.onFinishHydration(done);
    return unsub;
  }, []);
  return hydrated;
}

export function useLeagueData() {
  return useApp(useShallow(selectLeagueData));
}

/** Memoized analytics model for the current data and stat window. */
export function useModel(windowOverride?: ModelWindow) {
  const data = useLeagueData();
  const storeWindow = useApp((s) => s.window);
  const window = windowOverride ?? storeWindow;
  return useMemo(() => new LeagueModel(data, window), [data, window]);
}

export function useToday() {
  const [today, setToday] = useState(() => localIso(new Date()));
  useEffect(() => {
    const t = setInterval(() => setToday(localIso(new Date())), 60_000);
    return () => clearInterval(t);
  }, []);
  return today;
}

export function localIso(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
