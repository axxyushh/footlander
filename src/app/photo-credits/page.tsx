import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Pagination } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/states";
import { formatNumber } from "@/lib/format";
import { plainParams, type SearchParams } from "@/lib/utils";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Photo credits", description: "The photographer and licence of every player photo on Footlander." };
const SIZE = 100;

export default async function PhotoCredits({ searchParams }: { searchParams: SearchParams }) {
  const raw = await plainParams(searchParams);
  const page = Math.max(1, Math.min(10_000, Math.floor(Number(raw.page)) || 1));
  const where = { photoUrl: { not: null }, photoPage: { not: null } };
  const [total, rows] = await Promise.all([db.player.count({ where }), db.player.findMany({ where, orderBy: { searchName: "asc" }, take: SIZE, skip: (page - 1) * SIZE, select: { slug: true, fullName: true, photoCredit: true, photoLicence: true, photoPage: true } })]);
  return (
    <div className="wrap">
      <PageHeader title="Photo credits">Player photos come from Wikimedia Commons. Each belongs to its author and is used under the licence shown. {total ? `${formatNumber(total)} photos.` : ""}</PageHeader>
      {rows.length ? (
        <>
          <ul className="grid gap-x-10 border-t border-line lg:grid-cols-2">
            {rows.map((r) => <li key={r.slug} className="border-b border-line py-2.5"><Link href={`/players/${r.slug}`} className="font-medium hover:text-lime">{r.fullName}</Link><span className="block text-sm text-muted [overflow-wrap:anywhere]">{r.photoCredit}, <a href={r.photoPage!} className="link" rel="noopener license">{r.photoLicence}</a></span></li>)}
          </ul>
          <Pagination path="/photo-credits" params={raw} page={page} pageCount={Math.ceil(total / SIZE)} />
        </>
      ) : <EmptyState title="No photos yet">They are added in the background after the first start.</EmptyState>}
    </div>
  );
}
