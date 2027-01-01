/** Where a recorded position sits: how far up the pitch, and how far to the left (-) or right (+). */
export function place(position: string | null): { depth: number; side: number } | null {
  const p = (position ?? "").toLowerCase().replace(/center/g, "centre").replace(/-/g, " ").trim();
  if (!p || p === "substitute") return null;
  const side = /\bleft\b/.test(p) ? (/centre/.test(p) ? -1 : -2) : /\bright\b/.test(p) ? (/centre/.test(p) ? 1 : 2) : 0;
  const at = (depth: number) => ({ depth, side });
  if (/^g$|keeper/.test(p)) return at(0);
  if (/sweeper/.test(p)) return at(1.5);
  if (/wing back/.test(p)) return at(1.4);
  if (/^d$|defender|centre back|back/.test(p)) return at(side && !/centre/.test(p) ? 1.2 : 1);
  if (/defensive mid/.test(p)) return at(2);
  if (/attacking mid/.test(p)) return at(4);
  if (/^m$|mid/.test(p)) return at(side && !/centre/.test(p) ? 3.3 : 3);
  if (/wing/.test(p)) return at(4.3);
  if (/^f$|forward|striker|attack/.test(p)) return at(5);
  return null;
}

/**
 * Lays a starting eleven out in lines, goalkeeper first and each line from left to right.
 * Returns null unless there are eleven players with a known position, one of them in goal.
 */
export function lines<T extends { position: string | null; gridSlot: number | null }>(starters: T[], formation: string | null | undefined): T[][] | null {
  const placed = starters.map((player) => ({ player, at: place(player.position) }));
  if (starters.length !== 11 || placed.some((p) => !p.at)) return null;
  const all = placed.map((p) => ({ player: p.player, depth: p.at!.depth, side: p.at!.side, slot: p.player.gridSlot ?? 0 }));
  const keepers = all.filter((p) => p.depth === 0);
  if (keepers.length !== 1) return null;
  const shape = (formation?.match(/\d/g) ?? []).map(Number).filter(Boolean);
  const fits = shape.reduce((a, b) => a + b, 0) === 10;
  // With three at the back, the full-backs play as wing-backs in the next line.
  const depth = (p: (typeof all)[number]) => (fits && shape[0] === 3 && p.depth === 1.2 ? 3.3 : p.depth);
  const outfield = all.filter((p) => p.depth > 0).sort((a, b) => depth(a) - depth(b) || a.slot - b.slot);
  let rows: (typeof all)[] = [];
  if (fits) for (const n of shape) rows.push(outfield.splice(0, n));
  else rows = [outfield.filter((p) => p.depth < 2), outfield.filter((p) => p.depth >= 2 && p.depth < 4.3), outfield.filter((p) => p.depth >= 4.3)].filter((r) => r.length);
  // Slots count from the right, so players with the same position go in reverse.
  return [[keepers[0]!.player], ...rows.map((r) => r.sort((a, b) => a.side - b.side || b.slot - a.slot).map((p) => p.player))];
}
