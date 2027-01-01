import type { Metadata } from "next";
import { PageHeader, Section } from "@/components/ui/page";
import { EmptyState, Tag } from "@/components/ui/states";
import { formatDay, formatNumber } from "@/lib/format";
import { cached } from "@/server/cache";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Data sources", description: "Where every number on Footlander comes from, under which licence, and what is missing." };

const USAGE: Record<string, string> = { ANY: "Allowed on any deployment", NONCOMMERCIAL: "Non-commercial deployments only", LOCAL_RESEARCH: "Local research only", DEVELOPMENT: "Development only, never on a public site" };

export default async function DataSourcesPage() {
  const sources = await cached("data-sources", 300, async () => {
    const [providers, mapped] = await Promise.all([db.dataProvider.findMany({ orderBy: { priority: "desc" } }), db.externalMapping.groupBy({ by: ["providerKey", "entityType"], _count: true })]);
    return providers.map((p) => ({ ...p, counts: mapped.filter((m) => m.providerKey === p.key).map((m) => ({ type: m.entityType.toLowerCase(), count: m._count })) }));
  });
  const used = sources.filter((s) => s.counts.length);
  return (
    <div className="wrap">
      <PageHeader title="Data sources">Footlander shows only what its sources record. When something is missing, the page says so instead of estimating it.</PageHeader>
      <Section title="In use here">
        {used.length ? (
          <ul className="border-t border-line">
            {used.map((s) => (
              <li key={s.key} className="grid gap-x-10 gap-y-3 border-b border-line py-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.500fr)]">
                <div><h3 className="flex flex-wrap items-center gap-2.5 text-xl font-semibold">{s.homepage.startsWith("http") ? <a href={s.homepage} rel="noopener" className="link">{s.name}</a> : s.name}{s.isDemo ? <Tag tone="demo">Demo data</Tag> : null}</h3><p className="mt-1 text-soft">{s.attribution}</p></div>
                <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-[0.9375rem]">
                  <div><dt className="text-sm text-muted">Licence</dt><dd>{s.licenceUrl.startsWith("http") ? <a href={s.licenceUrl} rel="noopener license" className="link">{s.licence}</a> : s.licence}</dd></div>
                  <div><dt className="text-sm text-muted">Use</dt><dd>{USAGE[s.usage]}</dd></div>
                  <div><dt className="text-sm text-muted">Last loaded</dt><dd>{s.lastSyncedAt ? formatDay(String(s.lastSyncedAt)) : "Never"}{s.dataAsOf ? `, data to ${formatDay(String(s.dataAsOf))}` : ""}</dd></div>
                  <div><dt className="text-sm text-muted">Records matched</dt><dd>{s.counts.filter((c) => ["player", "team", "fixture"].includes(c.type)).map((c) => `${formatNumber(c.count)} ${c.type}s`).join(", ")}</dd></div>
                </dl>
              </li>
            ))}
          </ul>
        ) : <EmptyState title="No data loaded" />}
      </Section>
      <Section title="How conflicts are settled">
        <ul className="max-w-prose list-disc space-y-2 pl-5 text-soft">
          <li>Every player, team and match has one Footlander record, linked to each source&apos;s own ID.</li>
          <li>Two player records merge only on strong evidence: name with birth date, name with nationality, or the same shirt in the same match. Weaker matches wait for a person to check.</li>
          <li>When sources disagree, a fixed order decides, and the lower source only fills gaps.</li>
          <li>Heatmaps, passing maps and shot maps are drawn only from recorded coordinates.</li>
        </ul>
      </Section>
      <Section title="What we do not have">
        <ul className="max-w-prose list-disc space-y-2 pl-5 text-soft">
          <li>Badges of some smaller or former clubs, and photos of players nobody has published under a free licence. Plain shields and drawn shirts stand in. <a href="/photo-credits" className="link">Photo credits</a></li>
          <li>A player rating. We would need to publish and test a method first.</li>
          <li>Transfer fees, rumours and market values, until a licensed provider is connected.</li>
          <li>Height, weight and preferred foot for most players.</li>
          <li>Goal videos.</li>
        </ul>
      </Section>
    </div>
  );
}
