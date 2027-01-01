"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { withParams } from "@/lib/utils";
import { Field, Select } from "../ui/field";

export interface ScopeOption {
  value: string;
  label: string;
}

/** The season, competition and club selectors. They live in the URL, so every panel reads the same selection. */
export function ScopeSelect({ path, params, seasons, competitions, teams }: { path: string; params: Record<string, string | undefined>; seasons: ScopeOption[]; competitions: ScopeOption[]; teams?: ScopeOption[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (changes: Record<string, string>) => start(() => router.push(withParams(path, params, changes), { scroll: false }));
  return (
    <div className="grid gap-3 sm:grid-cols-3" aria-busy={pending}>
      <Field label="Season">
        <Select value={params.season ?? ""} onChange={(e) => go({ season: e.target.value, competition: "", team: "" })}>
          <option value="">All seasons we hold</option>
          {seasons.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
      </Field>
      <Field label="Competition">
        <Select value={params.competition ?? ""} onChange={(e) => go({ competition: e.target.value })}>
          <option value="">All competitions</option>
          {competitions.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
      </Field>
      {teams ? (
        <Field label="Team">
          <Select value={params.team ?? ""} onChange={(e) => go({ team: e.target.value })}>
            <option value="">All teams</option>
            {teams.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
        </Field>
      ) : null}
      <span role="status" className="sr-only">{pending ? "Updating statistics" : ""}</span>
    </div>
  );
}
