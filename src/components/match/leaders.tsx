import Link from "next/link";
import type { Leader } from "@/server/queries/competitions";
import { Flag } from "../ui/badges";

export function Leaders({ rows, unit }: { rows: Leader[]; unit: string }) {
  if (!rows.length) return <p className="text-soft">Our sources did not record {unit} for this season.</p>;
  const top = rows[0]!.value;
  return (
    <ol className="divide-y divide-line border-y border-line">
      {rows.map((p) => (
        <li key={p.id} className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-2.5">
          <span aria-hidden className="absolute bottom-0 left-0 h-0.5 bg-series-1" style={{ width: `${(100 * p.value) / top}%` }} />
          <span className="flex min-w-0 items-center gap-2.5">
            <Flag code={p.nationalityCode} />
            <span className="min-w-0">
              <Link href={`/players/${p.slug}`} className="block truncate font-medium hover:text-lime">{p.name}</Link>
              <span className="block truncate text-sm text-muted">{p.team}, {p.appearances} apps</span>
            </span>
          </span>
          <span className="font-display text-xl font-semibold tabular-nums" aria-label={`${p.value} ${unit}`}>{p.value}</span>
        </li>
      ))}
    </ol>
  );
}
