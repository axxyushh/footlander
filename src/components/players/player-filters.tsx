"use client";

import { SlidersHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Facets } from "@/server/queries/players";
import { POSITION_LABEL, seasonText } from "@/lib/format";
import { withParams } from "@/lib/utils";
import { Button } from "../ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "../ui/dialog";
import { Field, Input, Select } from "../ui/field";

type Params = Record<string, string | undefined>;

export function PlayerFilterBar({ facets, params, total, teamName }: { facets: Facets; params: Params; total: number; teamName: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(params.q ?? "");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  // The filters already asked for, which may be ahead of the page while it is loading. Building on
  // `params` instead would drop the first of two quick changes.
  const wanted = useRef(params);
  useEffect(() => {
    wanted.current = params;
  }, [params]);
  const go = (next: Params) => {
    wanted.current = next;
    start(() => router.replace(withParams("/players", next, {}), { scroll: false }));
  };
  const set = (changes: Record<string, string | null>) => go({ ...wanted.current, ...Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v || undefined])), page: undefined });
  const select = (key: string, label: string, options: [string, string][], any: string) => (
    <Field label={label}>
      <Select value={params[key] ?? ""} onChange={(e) => set({ [key]: e.target.value })}>
        <option value="">{any}</option>
        {options.map(([v, t]) => (
          <option key={v} value={v}>{t}</option>
        ))}
      </Select>
    </Field>
  );
  const active = ["position", "nationality", "competition", "season", "gender", "minAge", "maxAge", "team"].filter((k) => params[k]);
  const ages = Array.from({ length: 30 }, (_, i) => String(i + 15)).map((a): [string, string] => [a, a]);
  const fields = (
    <>
      {select("position", "Position", Object.entries(POSITION_LABEL), "Any position")}
      {select("competition", "League or competition", facets.competitions.map((c) => [c.slug, c.name]), "Any competition")}
      {select("season", "Season", facets.seasons.map((y) => [String(y), seasonText(y)]), "All seasons")}
      {select("nationality", "Nationality", facets.nationalities.map((n) => [n.code, n.name]), "Any nationality")}
      {select("gender", "Football", [["MEN", "Men's"], ["WOMEN", "Women's"]], "Men's and women's")}
      <div className="grid grid-cols-2 gap-3">
        {select("minAge", "Age from", ages, "Any")}
        {select("maxAge", "Age to", ages, "Any")}
      </div>
    </>
  );
  return (
    <div aria-busy={pending}>
      <div className="flex flex-wrap items-end gap-3">
        <form
          role="search"
          className="min-w-0 flex-[1_1_16rem]"
          onSubmit={(e) => {
            e.preventDefault();
            set({ q: q.trim() });
          }}
        >
          <Field label="Name">
            <Input
              type="search"
              value={q}
              placeholder="For example Bonmatí"
              onChange={(e) => {
                const value = e.target.value;
                setQ(value);
                clearTimeout(timer.current);
                timer.current = setTimeout(() => set({ q: value.trim() }), 300);
              }}
            />
          </Field>
        </form>
        <Field label="Sort by" className="flex-[1_1_9rem] sm:max-w-52">
          <Select value={params.sort ?? "goals"} onChange={(e) => set({ sort: e.target.value === "goals" ? null : e.target.value })}>
            <option value="goals">Goals</option>
            <option value="assists">Assists</option>
            <option value="appearances">Appearances</option>
            <option value="minutes">Minutes</option>
            <option value="xg">Expected goals</option>
            {facets.hasMarketValues ? <option value="value">Market value</option> : null}
            <option value="youngest">Youngest first</option>
            <option value="name">Name</option>
          </Select>
        </Field>
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="secondary" className="lg:hidden">
              <SlidersHorizontal aria-hidden /> Filters{active.length ? ` (${active.length})` : ""}
            </Button>
          </DialogTrigger>
          <DialogContent title="Filter players">
            <div className="grid gap-4">{fields}</div>
            <DialogClose asChild>
              <Button className="mt-6 w-full">Show {total.toLocaleString("en-GB")} players</Button>
            </DialogClose>
          </DialogContent>
        </Dialog>
      </div>
      <div className="mt-4 hidden grid-cols-3 gap-3 lg:grid xl:grid-cols-6">{fields}</div>
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-soft">
        <p role="status">{pending ? "Updating…" : `${total.toLocaleString("en-GB")} ${total === 1 ? "player" : "players"}${teamName ? ` at ${teamName}` : ""}`}</p>
        {active.length || params.q ? (
          <Button
            variant="ghost"
            size="small"
            onClick={() => {
              clearTimeout(timer.current);
              setQ("");
              go({});
            }}
          >
            Clear filters
          </Button>
        ) : null}
      </div>
    </div>
  );
}
