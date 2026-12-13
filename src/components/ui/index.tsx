"use client";

import clsx from "clsx";
import Link from "next/link";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { AlertTriangle, CheckCircle2, CircleDashed, FlaskConical, Info, XCircle } from "lucide-react";
import type { DataSource, InjuryInfo } from "@/lib/domain/types";
import { SOURCE_LABEL } from "@/lib/domain/types";

export function cn(...args: Parameters<typeof clsx>) {
  return clsx(...args);
}

export function Card({
  title,
  subtitle,
  action,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("min-w-0 rounded-xl border border-line bg-surface", className)}>
      {(title || action) && (
        <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            {title && <h2 className="text-[13px] font-semibold tracking-tight text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-ink-3">{subtitle}</p>}
          </div>
          {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </header>
      )}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

type Variant = "primary" | "secondary" | "ghost" | "danger";
export function Button({
  variant = "secondary",
  size = "md",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" }) {
  return (
    <button
      {...props}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-[13px]",
        variant === "primary" && "bg-accent text-white hover:bg-[#4a9af0]",
        variant === "secondary" && "border border-line-strong bg-surface-2 text-ink hover:bg-surface-3",
        variant === "ghost" && "text-ink-2 hover:bg-surface-2 hover:text-ink",
        variant === "danger" && "border border-[#5a2324] bg-[#2a1314] text-[#f1a3a3] hover:bg-[#3a1819]",
        className,
      )}
    />
  );
}

export function ButtonLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-md border border-line-strong bg-surface-2 px-3 text-[13px] font-medium text-ink hover:bg-surface-3",
        className,
      )}
    >
      {children}
    </Link>
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        "h-8 rounded-md border border-line-strong bg-surface-2 px-2.5 text-[13px] text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none",
        className,
      )}
    />
  );
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cn(
        "h-8 rounded-md border border-line-strong bg-surface-2 px-2 text-[13px] text-ink focus:border-accent focus:outline-none",
        className,
      )}
    >
      {children}
    </select>
  );
}

export function Label({ children, className }: { children: ReactNode; className?: string }) {
  return <label className={cn("mb-1 block text-[11px] font-medium uppercase tracking-wide text-ink-3", className)}>{children}</label>;
}

export function Badge({
  children,
  tone = "neutral",
  className,
  title,
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "good" | "warn" | "bad" | "sample";
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium leading-none",
        tone === "neutral" && "bg-surface-3 text-ink-2",
        tone === "accent" && "bg-accent-soft text-[#8cc0f5]",
        tone === "good" && "bg-[#3fbf5a1f] text-[#7fdc8f]",
        tone === "warn" && "bg-[#fbb3151f] text-[#fcd26b]",
        tone === "bad" && "bg-[#eb5a5b1f] text-[#f59a9b]",
        tone === "sample" && "bg-[#b38df51f] text-[#cdb3fa]",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function SourceBadge({ source }: { source?: DataSource }) {
  if (!source) return null;
  return (
    <Badge tone={source === "sample" ? "sample" : "neutral"} title={`Source: ${SOURCE_LABEL[source]}`}>
      {source === "sample" && <FlaskConical size={10} />}
      {SOURCE_LABEL[source]}
    </Badge>
  );
}

export function InjuryBadge({ injury, showHealthy = false }: { injury?: InjuryInfo; showHealthy?: boolean }) {
  if (!injury || injury.status === "unknown") return null;
  if (injury.status === "healthy") return showHealthy ? <Badge tone="good">Healthy</Badge> : null;
  const tone = injury.status === "day-to-day" || injury.status === "questionable" ? "warn" : "bad";
  const label: Record<string, string> = {
    "day-to-day": "DTD",
    questionable: "GTD",
    doubtful: "Doubtful",
    out: "OUT",
    "out-for-season": "Out (season)",
    suspended: "SUSP",
  };
  return (
    <Badge tone={tone} title={injury.note ? `${injury.note}${injury.updatedAt ? ` · ${injury.updatedAt}` : ""}` : undefined}>
      <AlertTriangle size={10} />
      {label[injury.status] ?? injury.status}
    </Badge>
  );
}

export function EmptyState({
  title,
  children,
  action,
  icon,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-line px-6 py-10 text-center">
      <div className="mb-3 text-ink-3">{icon ?? <CircleDashed size={22} />}</div>
      <p className="text-sm font-medium text-ink">{title}</p>
      {children && <div className="mt-1 max-w-md text-xs leading-relaxed text-ink-3">{children}</div>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function Notice({
  tone = "info",
  children,
  className,
}: {
  tone?: "info" | "warn" | "sample" | "good" | "bad";
  children: ReactNode;
  className?: string;
}) {
  const Icon = tone === "warn" ? AlertTriangle : tone === "good" ? CheckCircle2 : tone === "bad" ? XCircle : tone === "sample" ? FlaskConical : Info;
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed",
        tone === "info" && "border-line bg-surface-2 text-ink-2",
        tone === "warn" && "border-[#fbb31533] bg-[#fbb3150d] text-[#f3d27a]",
        tone === "sample" && "border-[#b38df533] bg-[#b38df50d] text-[#d7c3fb]",
        tone === "good" && "border-[#3fbf5a33] bg-[#3fbf5a0d] text-[#9fe0ab]",
        tone === "bad" && "border-[#eb5a5b33] bg-[#eb5a5b0d] text-[#f5a5a6]",
        className,
      )}
    >
      <Icon size={14} className="mt-0.5 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "good" | "bad" }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] uppercase tracking-wide text-ink-3">{label}</div>
      <div className={cn("mt-1 text-xl font-semibold tracking-tight", tone === "good" && "text-good", tone === "bad" && "text-bad")}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-ink-3">{sub}</div>}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = "md",
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  size?: "sm" | "md";
}) {
  return (
    <div className="inline-flex rounded-md border border-line-strong bg-surface-2 p-0.5" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded px-2.5 font-medium transition-colors",
            size === "sm" ? "h-6 text-[11px]" : "h-7 text-xs",
            o.value === value ? "bg-surface-3 text-ink shadow-sm" : "text-ink-3 hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-[13px] text-ink-3">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Small z-score chip with diverging color. */
export function ZChip({ z, className }: { z: number; className?: string }) {
  const strong = Math.abs(z) >= 1;
  return (
    <span
      className={cn(
        "inline-block min-w-[38px] rounded px-1 py-0.5 text-center text-[11px] tabular",
        z >= 1 && "bg-[#338ced33] text-[#a9d0f8]",
        z > 0.25 && z < 1 && "bg-[#338ced18] text-[#8bb9ea]",
        z <= 0.25 && z >= -0.25 && "text-ink-3",
        z < -0.25 && z > -1 && "bg-[#eb5a5b14] text-[#d99192]",
        z <= -1 && "bg-[#eb5a5b2e] text-[#f3a7a8]",
        strong && "font-medium",
        className,
      )}
    >
      {z > 0 ? "+" : ""}
      {z.toFixed(1)}
    </span>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 pt-16" onMouseDown={onClose}>
      <div
        className={cn("w-full rounded-xl border border-line-strong bg-surface shadow-2xl", wide ? "max-w-3xl" : "max-w-lg")}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h3 className="text-sm font-semibold">{title}</h3>
          <button onClick={onClose} className="text-ink-3 hover:text-ink" aria-label="Close">
            ✕
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-surface-2", className)} />;
}

export function pct(x: number) {
  return `${Math.round(x * 100)}%`;
}

export function signed(x: number, d = 2) {
  return `${x >= 0 ? "+" : ""}${x.toFixed(d)}`;
}
