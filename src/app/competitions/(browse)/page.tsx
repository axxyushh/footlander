import type { Metadata } from "next";
import Link from "next/link";
import { Flag } from "@/components/ui/badges";
import { PageHeader, Section } from "@/components/ui/page";
import { DemoTag, EmptyState } from "@/components/ui/states";
import { plural } from "@/lib/format";
import { listCompetitions } from "@/server/queries/competitions";

export const metadata: Metadata = { title: "Competitions", description: "Leagues, cups and international tournaments in men's and women's football, with tables, fixtures and top scorers." };

export default async function CompetitionsPage() {
  const all = await listCompetitions();
  const groups = [
    ["Leagues", all.filter((c) => c.kind === "LEAGUE" && c.gender === "MEN")],
    ["Cups", all.filter((c) => c.kind === "CUP")],
    ["International, men", all.filter((c) => c.kind === "INTERNATIONAL" && c.gender === "MEN")],
    ["Women's football", all.filter((c) => c.gender === "WOMEN")],
  ] as const;
  return (
    <div className="wrap">
      <PageHeader title="Competitions">Only competitions with data behind them are listed. The seasons shown are the ones we hold.</PageHeader>
      {all.length === 0 ? <EmptyState title="No competitions loaded">Load a data source first. The README explains how.</EmptyState> : null}
      {groups.map(([title, list]) =>
        list.length ? (
          <Section key={title} title={title}>
            <ul className="grid gap-x-10 border-t border-line sm:grid-cols-2 lg:grid-cols-3">
              {list.map((c) => (
                <li key={c.id} className="border-b border-line">
                  <Link href={`/competitions/${c.slug}`} className="flex min-h-16 items-center gap-3.5 py-3 hover:text-lime">
                    <Flag code={c.countryCode} className="h-[1.125rem] w-6" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2"><span className="truncate font-display text-lg font-semibold">{c.name}</span><DemoTag show={c.isDemo} /></span>
                      <span className="block text-sm text-muted">{plural(c.seasonCount, "season")}, {c.earliest === c.latest ? c.latest : `${c.earliest} to ${c.latest}`}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        ) : null,
      )}
    </div>
  );
}
