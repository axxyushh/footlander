/** Two faults in 11footy's shot locations, and how they are put right. */

/**
 * Since June 2026 shots without expected goals are measured from the wrong goal at half scale: a penalty, 12 m
 * out in every other match, sits at 58.5 m. They average about 59 m in each match, and real shots 90 m.
 */
export const WRONG_END = `select s.match_id from shots s join matches m using (match_id)
  where s.x_m is not null and s.xg is null and m.kickoff_utc >= '2026-06-01' group by s.match_id having avg(s.x_m) < 75`;
export const shotX = (x: number, xg: number | null, wrongEnd: boolean) => (wrongEnd && xg === null && x >= 52.5 ? 210 - 2 * x : x);

interface Shot { fixtureId: number; playerId?: number | null; minute: number; x: number; y: number; success?: boolean | null; xg?: number | null }

/** The source merges two feeds, and one shot can appear in both. Each copy without expected goals goes, one for one. */
export function dropRepeats<T extends Shot>(shots: T[]): T[] {
  const gone = new Set<T>();
  for (const list of Map.groupBy(shots.filter((s) => s.playerId), (s) => `${s.fixtureId}:${s.playerId}:${s.success}`).values()) {
    const pairs = list.flatMap((copy) =>
      copy.xg != null ? [] : list.flatMap((kept) => {
        const apart = Math.hypot(copy.x - kept.x, copy.y - kept.y);
        const together = Math.abs(copy.minute - kept.minute) <= 1;
        // For goals, either the minute or the place is enough. Other shots need both.
        return kept.xg != null && (copy.success ? together || apart < 6 : together && apart < 6) ? [{ copy, kept, apart }] : [];
      }),
    );
    const used = new Set<T>();
    for (const p of pairs.sort((a, b) => a.apart - b.apart)) {
      if (gone.has(p.copy) || used.has(p.kept)) continue;
      gone.add(p.copy);
      used.add(p.kept);
    }
  }
  return shots.filter((s) => !gone.has(s));
}
