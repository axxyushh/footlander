import Link from "next/link";
import type { ReactNode } from "react";
import { cn, withParams } from "@/lib/utils";

export function PageHeader({ title, children, aside }: { title: string; children?: ReactNode; aside?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 pb-8 pt-10">
      <div className="min-w-0">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
        {children ? <div className="mt-3 max-w-2xl text-lg text-soft">{children}</div> : null}
      </div>
      {aside}
    </header>
  );
}

export function Section({ title, aside, children, className, id }: { title: string; aside?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cn("min-w-0 py-8", className)}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Pagination({ path, params, page, pageCount }: { path: string; params: Record<string, string | string[] | undefined>; page: number; pageCount: number }) {
  if (pageCount <= 1) return null;
  const link = "inline-flex min-h-11 items-center rounded-control border border-line-strong px-4 font-semibold hover:border-soft";
  return (
    <nav aria-label="Pages" className="mt-8 flex items-center justify-between gap-4">
      {page > 1 ? <Link className={link} href={withParams(path, params, { page: page - 1 === 1 ? null : page - 1 })} rel="prev">Previous</Link> : <span />}
      <span className="text-sm text-muted">
        Page {page.toLocaleString("en-GB")} of {pageCount.toLocaleString("en-GB")}
      </span>
      {page < pageCount ? <Link className={link} href={withParams(path, params, { page: page + 1 })} rel="next">Next</Link> : <span />}
    </nav>
  );
}

export function TabLinks({ label, items }: { label: string; items: { href: string; text: string; active: boolean }[] }) {
  return (
    <nav aria-label={label} className="scroll-x -mx-1 flex gap-1 border-b border-line px-1">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          scroll={false}
          aria-current={i.active ? "page" : undefined}
          className={cn("-mb-px whitespace-nowrap border-b-2 px-3 py-3 font-medium", i.active ? "border-lime text-text" : "border-transparent text-muted hover:text-text")}
        >
          {i.text}
        </Link>
      ))}
    </nav>
  );
}
