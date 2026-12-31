import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Crest, Flag, type CrestTeam } from "@/components/ui/badges";
import { LinkSelect, SearchForm } from "@/components/ui/link-select";
import { PageHeader, Pagination, Section } from "@/components/ui/page";
import { DemoTag, EmptyState, Notice, Tag } from "@/components/ui/states";
import { formatDay, formatMoney, formatNumber } from "@/lib/format";
import { plainParams, type SearchParams } from "@/lib/utils";
import { clubBalances, searchTransfers, transferCounts, transferFilters } from "@/server/queries/transfers";

export const metadata: Metadata = { title: "Transfers", description: "Confirmed transfers, clearly labelled rumours, and club changes seen in matchday squads." };

const TYPE: Record<string, string> = { PERMANENT: "Permanent", LOAN: "Loan", FREE: "Free transfer", LOAN_RETURN: "Back from loan", UNKNOWN: "Type not known" };

function Club({ team }: { team: (CrestTeam & { slug: string }) | null }) {
  return team ? <Link href={`/teams/${team.slug}`} className="inline-flex min-w-0 items-center gap-2 hover:text-lime"><Crest team={team} size={20} /><span className="truncate">{team.name}</span></Link> : <span className="text-muted">Unknown club</span>;
}

export default async function TransfersPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await plainParams(searchParams);
  const filters = transferFilters.parse(raw);
  const [{ transfers, total }, counts, balances] = await Promise.all([searchTransfers(filters), transferCounts(), clubBalances()]);
  const real = counts.some((c) => c.status === "CONFIRMED" && !c.isDemo);
  const demo = counts.some((c) => c.isDemo);
  return (
    <div className="wrap">
      <PageHeader title="Transfers">Confirmed deals, rumours and club changes are kept apart and always labelled.</PageHeader>
      {!real ? (
        <Notice title="Fees and rumours need a transfer data provider">
          Most entries here are club changes: a player named in a matchday squad for a new club. That shows the move happened, but not the fee, the type of deal or the signing date.
          {demo ? " Entries tagged Demo data are fictional and show how confirmed deals and rumours will look." : ""}
        </Notice>
      ) : null}
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <SearchForm path="/transfers" params={raw} label="Player" placeholder="Player name" />
        <LinkSelect label="Show" name="status" path="/transfers" params={raw} any="Everything" options={[{ value: "CONFIRMED", label: "Confirmed transfers" }, { value: "RUMOUR", label: "Rumours" }, { value: "OBSERVED", label: "Club changes seen in squads" }]} />
      </div>
      <p className="mb-2 mt-5 text-soft" role="status">{formatNumber(total)} {total === 1 ? "entry" : "entries"}</p>
      {transfers.length ? (
        <ul className="border-t border-line">
          {transfers.map((t) => (
            <li key={t.id} className="grid gap-x-6 gap-y-2 border-b border-line py-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.600fr)_minmax(0,16rem)] lg:items-center">
              <Link href={`/players/${t.player.slug}`} className="flex min-w-0 items-center gap-2.5 text-lg font-semibold hover:text-lime"><Flag code={t.player.nationalityCode} /><span className="truncate">{t.player.fullName}</span></Link>
              <span className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3"><Club team={t.fromTeam} /><ArrowRight className="size-4 text-muted" aria-label="to" /><Club team={t.toTeam} /></span>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted lg:justify-end">
                <DemoTag show={t.isDemo} />
                {t.status === "RUMOUR" ? <Tag tone="rumour">Rumour, not confirmed</Tag> : t.status === "CONFIRMED" ? <Tag>Confirmed</Tag> : null}
                {t.status !== "OBSERVED" ? <span>{TYPE[t.type]}{t.feeAmount ? `, ${formatMoney(t.feeAmount, t.feeCurrency ?? "EUR")}` : ""}{t.loanUntil ? `, until ${formatDay(t.loanUntil.toISOString())}` : ""}</span> : <span>First in a squad</span>}
                <span>{formatDay(t.date.toISOString())}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : <EmptyState title={filters.status === "RUMOUR" ? "No rumours on file" : "No transfers match"}>{filters.status === "RUMOUR" ? "We do not carry rumours without a licensed source." : "Try another name, or show everything."}</EmptyState>}
      <Pagination path="/transfers" params={raw} page={filters.page} pageCount={Math.ceil(total / filters.pageSize)} />
      {balances.length ? (
        <Section title="Club spending and income" aside={<DemoTag show={balances.some((b) => b.isDemo)} />}>
          <div className="scroll-x" tabIndex={0} role="region" aria-label="Club spending and income">
            <table className="data-table">
              <thead><tr><th className="text-start">Club</th><th>Spent</th><th>Received</th><th>Balance</th></tr></thead>
              <tbody>{balances.map((b) => <tr key={`${b.slug}${b.currency}`}><td className="text-start"><Link className="link" href={`/teams/${b.slug}`}>{b.name}</Link></td><td>{formatMoney(b.spent, b.currency)}</td><td>{formatMoney(b.income, b.currency)}</td><td className="font-semibold">{formatMoney(b.income - b.spent, b.currency)}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="mt-3 text-sm text-muted">Only confirmed transfers with a published fee are counted.</p>
        </Section>
      ) : null}
    </div>
  );
}
