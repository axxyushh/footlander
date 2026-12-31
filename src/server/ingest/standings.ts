export interface ResultRow {
  homeTeamId: number;
  awayTeamId: number;
  homeGoals: number | null;
  awayGoals: number | null;
  kickoffAt: Date;
}

export interface TableRow {
  teamId: number;
  position: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  form: string;
}

/** League table from results: three points a win, then goal difference, goals scored, team ID. */
export function buildTable(results: ResultRow[], teamIds: Iterable<number> = []): TableRow[] {
  const table = new Map<number, Omit<TableRow, "position" | "form"> & { form: string[] }>();
  const row = (teamId: number) => {
    let r = table.get(teamId);
    if (!r) table.set(teamId, (r = { teamId, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0, form: [] }));
    return r;
  };
  for (const id of teamIds) row(id);
  for (const m of [...results].sort((a, b) => a.kickoffAt.getTime() - b.kickoffAt.getTime())) {
    if (m.homeGoals === null || m.awayGoals === null) continue;
    for (const [id, gf, ga] of [
      [m.homeTeamId, m.homeGoals, m.awayGoals],
      [m.awayTeamId, m.awayGoals, m.homeGoals],
    ] as const) {
      const r = row(id);
      r.played += 1;
      r.goalsFor += gf;
      r.goalsAgainst += ga;
      const result = gf > ga ? "W" : gf === ga ? "D" : "L";
      r.form.push(result);
      if (result === "W") r.won += 1;
      if (result === "D") r.drawn += 1;
      if (result === "L") r.lost += 1;
      r.points += result === "W" ? 3 : result === "D" ? 1 : 0;
    }
  }
  return [...table.values()]
    .sort((a, b) => b.points - a.points || b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst) || b.goalsFor - a.goalsFor || a.teamId - b.teamId)
    .map((r, i) => ({ ...r, position: i + 1, form: r.form.slice(-5).join("") }));
}
