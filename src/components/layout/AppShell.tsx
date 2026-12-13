"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import {
  ArrowLeftRight,
  Bot,
  Database,
  LayoutDashboard,
  Menu,
  Radar,
  Search,
  Settings,
  Swords,
  Trophy,
  Users,
  UserSearch,
  X,
} from "lucide-react";
import { cn, Segmented, Skeleton } from "@/components/ui";
import { useHydrated } from "@/lib/store/hooks";
import { isSampleMode, useApp } from "@/lib/store/store";
import type { ModelWindow } from "@/lib/analytics/model";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/roster", label: "Roster Analyzer", icon: Users },
  { href: "/matchup", label: "Matchup", icon: Swords },
  { href: "/trade", label: "Trade Analyzer", icon: ArrowLeftRight },
  { href: "/trade-finder", label: "Trade Finder", icon: Radar },
  { href: "/waivers", label: "Waiver Scout", icon: UserSearch },
  { href: "/players", label: "Players", icon: Search },
  { href: "/league", label: "League", icon: Trophy },
  { href: "/advisor", label: "AI Advisor", icon: Bot },
];
const NAV_BOTTOM = [
  { href: "/data", label: "Data & Imports", icon: Database },
  { href: "/settings", label: "League Settings", icon: Settings },
];

export const WINDOW_OPTIONS: { value: ModelWindow; label: string }[] = [
  { value: "season", label: "Season" },
  { value: "l30", label: "L30" },
  { value: "l14", label: "L14" },
  { value: "l7", label: "L7" },
  { value: "blend", label: "Blend" },
];

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const item = (n: (typeof NAV)[number]) => {
    const active = n.href === "/" ? pathname === "/" : pathname === n.href || pathname.startsWith(n.href + "/");
    const Icon = n.icon;
    return (
      <Link
        key={n.href}
        href={n.href}
        onClick={onNavigate}
        className={cn(
          "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
          active ? "bg-surface-3 text-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
        )}
      >
        <Icon size={15} className={active ? "text-accent" : "text-ink-3"} />
        {n.label}
      </Link>
    );
  };
  return (
    <div className="flex h-full flex-col">
      <nav className="flex flex-col gap-0.5">{NAV.map(item)}</nav>
      <div className="mt-auto flex flex-col gap-0.5 border-t border-line pt-3">{NAV_BOTTOM.map(item)}</div>
    </div>
  );
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2 px-2.5">
      <span className="grid h-6 w-6 place-items-center rounded-md bg-accent text-[11px] font-bold text-white">IQ</span>
      <span className="text-[14px] font-semibold tracking-tight">FantasyIQ</span>
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const window = useApp((s) => s.window);
  const setWindow = useApp((s) => s.setWindow);
  const sample = useApp(isSampleMode);
  const leagueName = useApp((s) => s.settings.name);

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-line bg-[#0c0c0e] px-3 py-4 lg:flex">
        <Brand />
        <div className="mt-6 flex-1">
          <Suspense fallback={null}>
            <NavLinks />
          </Suspense>
        </div>
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={() => setOpen(false)}>
          <aside
            className="h-full w-64 border-r border-line bg-[#0c0c0e] px-3 py-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <Brand />
              <button onClick={() => setOpen(false)} className="text-ink-3" aria-label="Close menu">
                <X size={18} />
              </button>
            </div>
            <div className="mt-6 h-[calc(100%-3rem)]">
              <Suspense fallback={null}>
                <NavLinks onNavigate={() => setOpen(false)} />
              </Suspense>
            </div>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-12 items-center gap-3 border-b border-line bg-bg/85 px-4 backdrop-blur">
          <button className="text-ink-2 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu size={18} />
          </button>
          <div className="min-w-0 truncate text-[13px] text-ink-2">
            {hydrated ? leagueName : ""}
            {hydrated && sample && (
              <span className="ml-2 rounded bg-[#b38df51f] px-1.5 py-0.5 text-[10.5px] font-medium text-[#cdb3fa]">
                SAMPLE DATA · fictional players
              </span>
            )}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-[11px] uppercase tracking-wide text-ink-3 sm:inline">Stats</span>
            {hydrated && <Segmented size="sm" value={window} options={WINDOW_OPTIONS} onChange={setWindow} />}
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 lg:px-8">
          {hydrated ? (
            children
          ) : (
            <div className="space-y-4">
              <Skeleton className="h-8 w-64" />
              <div className="grid gap-4 md:grid-cols-3">
                <Skeleton className="h-40" />
                <Skeleton className="h-40" />
                <Skeleton className="h-40" />
              </div>
            </div>
          )}
        </main>
        <footer className="border-t border-line px-6 py-3 text-[11px] text-ink-3">
          FantasyIQ is an independent tool and is not affiliated with Yahoo or the NBA. Statistics show their source next to them.
        </footer>
      </div>
    </div>
  );
}
