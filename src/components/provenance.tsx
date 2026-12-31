import Link from "next/link";
import { providerInfo } from "@/server/providers/registry";
import { formatDay } from "@/lib/format";

/** Names the sources behind what is on the page. */
export function Sources({ keys, asOf }: { keys: (string | null | undefined)[]; asOf?: string | null }) {
  const known = [...new Set(keys)].flatMap((k) => (k ? (providerInfo(k) ?? []) : []));
  if (known.length === 0) return null;
  return (
    <p className="border-t border-line py-6 text-sm text-muted">
      Data: {known.map((p) => p.attribution).join("; ")}.{asOf ? ` Data to ${formatDay(asOf)}.` : ""}{" "}
      <Link href="/data-sources" className="link text-soft">About our sources</Link>
    </p>
  );
}
