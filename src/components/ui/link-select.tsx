"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { withParams } from "@/lib/utils";
import { Field, Select } from "./field";

/** A select whose value lives in the URL. */
export function LinkSelect({ label, name, path, params, options, any, reset = [], className }: { label: string; name: string; path: string; params: Record<string, string | undefined>; options: { value: string; label: string }[]; any?: string; reset?: string[]; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Field label={label} className={className}>
      <Select aria-busy={pending} value={params[name] ?? ""} onChange={(e) => start(() => router.push(withParams(path, params, { page: null, ...Object.fromEntries(reset.map((r) => [r, null])), [name]: e.target.value }), { scroll: false }))}>
        {any ? <option value="">{any}</option> : null}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </Select>
    </Field>
  );
}

export function SearchForm({ path, params, label, placeholder }: { path: string; params: Record<string, string | undefined>; label: string; placeholder: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <form
      role="search"
      aria-busy={pending}
      className="min-w-0"
      onSubmit={(e) => {
        e.preventDefault();
        const q = String(new FormData(e.currentTarget).get("q") ?? "").trim();
        start(() => router.push(withParams(path, params, { q, page: null }), { scroll: false }));
      }}
    >
      <Field label={label}>
        <input key={params.q ?? ""} name="q" type="search" defaultValue={params.q ?? ""} placeholder={placeholder} enterKeyHint="search" className="min-h-11 w-full rounded-control border border-line-strong bg-surface px-3 text-base placeholder:text-muted hover:border-soft" />
      </Field>
    </form>
  );
}
