import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Half a centre circle: an empty pitch waiting for play. */
function EmptyPitch() {
  return (
    <svg viewBox="0 0 160 56" aria-hidden className="mb-4 w-36 text-line-strong">
      <path d="M0 55.5h160M56 55a24 24 0 0 1 48 0" fill="none" stroke="currentColor" />
      <circle cx="80" cy="54" r="2.5" fill="currentColor" />
    </svg>
  );
}

export function EmptyState({ title, children, action, className }: { title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-start border-y border-line py-10", className)}>
      <EmptyPitch />
      <h3 className="text-xl font-semibold">{title}</h3>
      {children ? <div className="mt-1.5 max-w-prose text-soft">{children}</div> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-shimmer rounded-control bg-[linear-gradient(90deg,var(--color-surface)_25%,var(--color-raised)_50%,var(--color-surface)_75%)] bg-[length:200%_100%]", className)} />;
}

export function PageSkeleton() {
  return (
    <div className="wrap py-10" role="status">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-10 w-64 max-w-full" />
      <Skeleton className="mt-4 h-5 w-96 max-w-full" />
      <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-56" />
        ))}
      </div>
    </div>
  );
}

const TAGS = {
  live: "bg-lime text-lime-ink",
  demo: "bg-amber text-amber-ink",
  replay: "bg-amber text-amber-ink",
  rumour: "border border-amber text-amber",
  plain: "border border-line-strong text-soft",
} as const;

export function Tag({ tone = "plain", children, className }: { tone?: keyof typeof TAGS; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-[3px] px-2 text-[0.8125rem] font-semibold", TAGS[tone], className)}>{children}</span>;
}

export const DemoTag = ({ show }: { show?: boolean }) => (show ? <Tag tone="demo">Demo data</Tag> : null);

export function Notice({ title, children, tone = "amber" }: { title: string; children: ReactNode; tone?: "amber" | "line" }) {
  return (
    <div role="note" className={cn("border-l-4 bg-surface px-4 py-3", tone === "amber" ? "border-amber" : "border-line-strong")}>
      <p className="font-semibold">{title}</p>
      <div className="text-[0.9375rem] text-soft">{children}</div>
    </div>
  );
}
