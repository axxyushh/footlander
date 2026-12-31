import { formatMetric, METRIC, METRICS } from "@/lib/metrics";
import type { PercentileResult } from "@/server/queries/players";
import { POSITION_LABEL } from "@/lib/format";

/** One bar per measure, all on the same 0–100 scale. */
export function PercentileBars({ result, position }: { result: PercentileResult; position: string }) {
  const groups = [...new Set(METRICS.map((m) => m.group))].map((g) => ({ g, rows: result.rows.filter((r) => METRIC[r.key]!.group === g) })).filter((x) => x.rows.length);
  return (
    <div>
      <p className="mb-5 max-w-prose text-soft">
        Per 90 minutes, against {result.peers} {(POSITION_LABEL[position] ?? "player").toLowerCase()}s in the {result.competition} {result.season} with at least {result.minMinutes.toLocaleString("en-GB")} minutes. 90 means better than 90% of them.
      </p>
      <div className="grid gap-x-12 gap-y-7 lg:grid-cols-2">
        {groups.map(({ g, rows }) => (
          <div key={g}>
            <h3 className="mb-2 text-lg font-semibold">{g}</h3>
            <ul className="space-y-2.5">
              {rows.map((r) => (
                <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_3.500rem] items-center gap-x-3 sm:grid-cols-[10.500rem_minmax(0,1fr)_3.500rem]">
                  <span className="truncate text-[0.9375rem] text-soft">{METRIC[r.key]!.label}</span>
                  <span className="order-3 col-span-2 mt-1 h-2 bg-raised sm:order-none sm:col-span-1 sm:mt-0" aria-hidden>
                    <span className="block h-full rounded-r-[3px] bg-series-1" style={{ width: `${Math.max(1, r.percentile)}%` }} />
                  </span>
                  <span className="text-right tabular-nums">
                    <span className="font-semibold">{r.percentile}</span>
                    <span className="sr-only">th percentile, </span>
                    <span className="block text-xs text-muted">{formatMetric(r.key, r.value, true)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
