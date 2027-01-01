export type MetricGroup = "Playing time" | "Shooting" | "Passing" | "Defending" | "Possession" | "Discipline" | "Goalkeeping";
export type PositionGroupKey = "GOALKEEPER" | "DEFENDER" | "MIDFIELDER" | "FORWARD";

export interface MetricDef {
  key: string;
  label: string;
  short: string;
  group: MetricGroup;
  /** "count" can be shown per 90 minutes. "rate" is computed from two counts and never divided again. */
  kind: "count" | "rate";
  decimals: number;
  lowerIsBetter?: boolean;
  /** For rates: numerator and denominator keys, scaled to a percentage. */
  ratio?: [string, string];
  /** Restricts percentile and comparison use to these positions. */
  only?: PositionGroupKey[];
  help?: string;
}

const OUTFIELD: PositionGroupKey[] = ["DEFENDER", "MIDFIELDER", "FORWARD"];

/** The statistical model. A provider writes any subset of these keys; a missing key means unknown. */
export const METRICS: MetricDef[] = [
  { key: "appearances", label: "Appearances", short: "Apps", group: "Playing time", kind: "count", decimals: 0 },
  { key: "starts", label: "Starts", short: "Starts", group: "Playing time", kind: "count", decimals: 0 },
  { key: "minutes", label: "Minutes played", short: "Mins", group: "Playing time", kind: "count", decimals: 0 },

  { key: "goals", label: "Goals", short: "G", group: "Shooting", kind: "count", decimals: 0, only: OUTFIELD },
  { key: "xg", label: "Expected goals (xG)", short: "xG", group: "Shooting", kind: "count", decimals: 2, only: OUTFIELD, help: "How many goals an average player would score from the same shots. A few shots have no recorded location and are not counted." },
  { key: "shots", label: "Shots", short: "Shots", group: "Shooting", kind: "count", decimals: 0, only: OUTFIELD },
  { key: "shotsOnTarget", label: "Shots on target", short: "SoT", group: "Shooting", kind: "count", decimals: 0, only: OUTFIELD },
  { key: "shotAccuracy", label: "Shot accuracy", short: "Shot %", group: "Shooting", kind: "rate", decimals: 0, ratio: ["shotsOnTarget", "shots"], only: OUTFIELD },
  { key: "penaltiesScored", label: "Penalties scored", short: "Pens", group: "Shooting", kind: "count", decimals: 0, only: OUTFIELD },
  { key: "penaltiesTaken", label: "Penalties taken", short: "Pen att", group: "Shooting", kind: "count", decimals: 0, only: OUTFIELD },

  { key: "assists", label: "Assists", short: "A", group: "Passing", kind: "count", decimals: 0, only: OUTFIELD },
  { key: "xa", label: "Expected assists (xA)", short: "xA", group: "Passing", kind: "count", decimals: 2, only: OUTFIELD, help: "The xG of the shots this player set up." },
  { key: "keyPasses", label: "Key passes", short: "KP", group: "Passing", kind: "count", decimals: 0, only: OUTFIELD, help: "Passes that led straight to a shot." },
  { key: "passes", label: "Passes", short: "Pass", group: "Passing", kind: "count", decimals: 0 },
  { key: "passesCompleted", label: "Passes completed", short: "Cmp", group: "Passing", kind: "count", decimals: 0 },
  { key: "passAccuracy", label: "Pass accuracy", short: "Pass %", group: "Passing", kind: "rate", decimals: 0, ratio: ["passesCompleted", "passes"] },

  { key: "touches", label: "On-ball actions", short: "Actions", group: "Possession", kind: "count", decimals: 0 },
  { key: "dribbles", label: "Dribbles attempted", short: "Drb", group: "Possession", kind: "count", decimals: 0, only: OUTFIELD },
  { key: "dribblesCompleted", label: "Dribbles completed", short: "Drb won", group: "Possession", kind: "count", decimals: 0, only: OUTFIELD },

  { key: "tackles", label: "Tackles", short: "Tkl", group: "Defending", kind: "count", decimals: 0, only: OUTFIELD },
  { key: "interceptions", label: "Interceptions", short: "Int", group: "Defending", kind: "count", decimals: 0, only: OUTFIELD },
  { key: "clearances", label: "Clearances", short: "Clr", group: "Defending", kind: "count", decimals: 0, only: OUTFIELD },
  { key: "blocks", label: "Blocks", short: "Blk", group: "Defending", kind: "count", decimals: 0, only: OUTFIELD },
  { key: "recoveries", label: "Ball recoveries", short: "Rec", group: "Defending", kind: "count", decimals: 0, only: OUTFIELD },
  { key: "duels", label: "Duels", short: "Duels", group: "Defending", kind: "count", decimals: 0, only: OUTFIELD },
  { key: "duelsWon", label: "Duels won", short: "Duels W", group: "Defending", kind: "count", decimals: 0, only: OUTFIELD },
  { key: "aerials", label: "Aerial duels", short: "Aer", group: "Defending", kind: "count", decimals: 0, only: OUTFIELD },
  { key: "aerialsWon", label: "Aerial duels won", short: "Aer W", group: "Defending", kind: "count", decimals: 0, only: OUTFIELD },
  { key: "aerialSuccess", label: "Aerial success", short: "Aer %", group: "Defending", kind: "rate", decimals: 0, ratio: ["aerialsWon", "aerials"], only: OUTFIELD },

  { key: "yellowCards", label: "Yellow cards", short: "YC", group: "Discipline", kind: "count", decimals: 0, lowerIsBetter: true },
  { key: "redCards", label: "Red cards", short: "RC", group: "Discipline", kind: "count", decimals: 0, lowerIsBetter: true },
  { key: "foulsCommitted", label: "Fouls committed", short: "Fouls", group: "Discipline", kind: "count", decimals: 0, lowerIsBetter: true },
  { key: "foulsSuffered", label: "Fouls won", short: "Fouled", group: "Discipline", kind: "count", decimals: 0 },

  { key: "saves", label: "Saves", short: "Sv", group: "Goalkeeping", kind: "count", decimals: 0, only: ["GOALKEEPER"] },
  { key: "goalsConceded", label: "Goals conceded", short: "GC", group: "Goalkeeping", kind: "count", decimals: 0, lowerIsBetter: true, only: ["GOALKEEPER"] },
  { key: "cleanSheets", label: "Clean sheets", short: "CS", group: "Goalkeeping", kind: "count", decimals: 0, only: ["GOALKEEPER"] },
  { key: "savePercentage", label: "Save percentage", short: "Sv %", group: "Goalkeeping", kind: "rate", decimals: 0, only: ["GOALKEEPER"], help: "Saves divided by saves plus goals conceded." },
];

export const METRIC = Object.fromEntries(METRICS.map((m) => [m.key, m])) as Record<string, MetricDef>;
export const CORE_KEYS = ["appearances", "starts", "minutes", "goals", "assists", "yellowCards", "redCards"] as const;

export type StatLine = Record<string, number>;

export interface StatRow {
  appearances: number;
  starts: number | null;
  minutes: number | null;
  goals: number;
  assists: number | null;
  yellowCards: number | null;
  redCards: number | null;
  metrics: unknown;
}

function flatten(row: StatRow): StatLine {
  const line: StatLine = {};
  for (const key of CORE_KEYS) if (row[key] !== null) line[key] = row[key];
  for (const [key, value] of Object.entries((row.metrics ?? {}) as Record<string, unknown>)) {
    if (typeof value === "number" && key in METRIC && !(key in line)) line[key] = value;
  }
  return line;
}

export interface Totals {
  line: StatLine;
  /** Metrics known for only some of the rows, so their total covers part of the period. */
  partial: string[];
  /** For each partial metric, the rows that have it. Its per-90 rate and any comparison belong to these alone. */
  cover: Record<string, { appearances: number; minutes: number | null; goals: number }>;
}

/** Adds stat rows. A metric missing from some rows is still totalled but reported as partial. */
export function sumRows(rows: StatRow[]): Totals {
  const played = rows.filter((r) => r.appearances > 0);
  const lines = (played.length ? played : rows).map(flatten);
  const line: StatLine = {};
  const seen: Record<string, number> = {};
  const cover: Totals["cover"] = {};
  for (const l of lines) {
    for (const [key, value] of Object.entries(l)) {
      line[key] = (line[key] ?? 0) + value;
      seen[key] = (seen[key] ?? 0) + 1;
      const c = (cover[key] ??= { appearances: 0, minutes: 0, goals: 0 });
      c.appearances += l.appearances ?? 0;
      c.goals += l.goals ?? 0;
      c.minutes = c.minutes === null || l.minutes === undefined ? null : c.minutes + l.minutes;
    }
  }
  const partial = Object.keys(seen).filter((k) => seen[k]! < lines.length);
  // Scored is known for more matches than taken, and together they would read as a wrong success rate.
  if (partial.includes("penaltiesTaken")) delete line.penaltiesTaken;
  return { line: withRates(line), partial, cover: Object.fromEntries(partial.map((k) => [k, cover[k]!])) };
}

export function withRates(line: StatLine): StatLine {
  const out = { ...line };
  for (const m of METRICS) {
    if (!m.ratio) continue;
    const [top, bottom] = m.ratio;
    if (line[top] !== undefined && line[bottom]) out[m.key] = (100 * line[top]!) / line[bottom]!;
    else delete out[m.key];
  }
  if (line.saves !== undefined && line.goalsConceded !== undefined && line.saves + line.goalsConceded > 0) {
    out.savePercentage = (100 * line.saves) / (line.saves + line.goalsConceded);
  }
  return out;
}

const PLAYING_TIME = new Set(["appearances", "starts", "minutes"]);
export const isPer90able = (key: string) => METRIC[key]?.kind === "count" && !PLAYING_TIME.has(key);

/** Null when there are no minutes, because a rate over nothing is meaningless. */
export function per90(line: StatLine, key: string): number | null {
  const value = line[key];
  if (value === undefined) return null;
  if (!isPer90able(key)) return value;
  return line.minutes ? (value * 90) / line.minutes : null;
}

export function formatMetric(key: string, value: number | null | undefined, asPer90 = false): string {
  if (value === null || value === undefined) return "–";
  const def = METRIC[key];
  if (def?.kind === "rate") return `${value.toFixed(def.decimals)}%`;
  if (asPer90 && isPer90able(key)) return value.toFixed(2);
  return value.toLocaleString("en-GB", { minimumFractionDigits: def?.decimals ?? 0, maximumFractionDigits: def?.decimals ?? 0 });
}

export function metricsFor(position: PositionGroupKey | null | undefined): MetricDef[] {
  return METRICS.filter((m) => !m.only || !position || m.only.includes(position));
}
