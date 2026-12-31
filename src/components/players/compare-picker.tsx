"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { withParams } from "@/lib/utils";
import { SearchBox } from "../layout/global-search";

export function ComparePicker({ players, params }: { players: { slug: string; name: string }[]; params: Record<string, string | undefined> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (slugs: string[]) => start(() => router.push(withParams("/compare", params, { players: slugs.join(",") }), { scroll: false }));
  const slugs = players.map((p) => p.slug);
  return (
    <div aria-busy={pending}>
      <ul className="flex flex-wrap gap-2">
        {players.map((p) => (
          <li key={p.slug} className="flex items-center rounded-control border border-line-strong bg-raised pl-3.5 font-medium">
            {p.name}
            <button type="button" aria-label={`Remove ${p.name}`} onClick={() => go(slugs.filter((s) => s !== p.slug))} className="ml-1 grid size-11 place-items-center text-muted hover:text-text"><X className="size-4" aria-hidden /></button>
          </li>
        ))}
      </ul>
      {players.length < 4 ? <SearchBox kind="player" label="Add a player to compare" className="mt-3 max-w-md" onPick={(s) => !slugs.includes(s.slug) && go([...slugs, s.slug])} /> : <p className="mt-3 text-sm text-muted">Four players is the most that stays readable. Remove one to add another.</p>}
    </div>
  );
}
