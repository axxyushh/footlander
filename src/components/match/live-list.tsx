"use client";

import { useState } from "react";
import { useLive } from "@/hooks/use-live";
import { api } from "@/lib/api-client";
import type { FixtureDto } from "@/server/queries/fixtures";
import { FixtureRow, isPlaying } from "./fixture-row";
import { Freshness } from "./freshness";

/** Every match being played, kept up to date. */
export function useLiveFixtures(initial: FixtureDto[]) {
  const [list, setList] = useState(initial);
  const connection = useLive<{ kind: "score"; fixture: FixtureDto }>(
    "/api/v1/fixtures/live/stream",
    ({ fixture }) =>
      setList((old) => {
        const rest = old.filter((f) => f.id !== fixture.id);
        const before = old.find((f) => f.id === fixture.id);
        if (before && before.lastSyncedAt > fixture.lastSyncedAt) return old;
        // A match that has just finished stays on screen with its final score.
        return isPlaying(fixture.status) || before ? [...rest, fixture].sort((a, b) => a.kickoffAt.localeCompare(b.kickoffAt) || a.id - b.id) : old;
      }),
    async () => setList((await api<FixtureDto[]>("/api/v1/fixtures/live")).data),
  );
  return { list, connection };
}

export function LiveList({ initial }: { initial: FixtureDto[] }) {
  const { list, connection } = useLiveFixtures(initial);
  const latest = list.map((f) => f.lastSyncedAt).sort().at(-1);
  if (list.length === 0) return <p className="border-y border-line py-6 text-soft">No match in our competitions is being played right now. This list fills by itself when one kicks off.</p>;
  return (
    <>
      <div className="grid gap-x-10 border-t border-line lg:grid-cols-2">{list.map((f) => <FixtureRow key={f.id} f={f} showCompetition />)}</div>
      {latest ? <div className="mt-3 flex"><Freshness at={latest} connection={connection} playing={list.some((f) => isPlaying(f.status))} /></div> : null}
    </>
  );
}
