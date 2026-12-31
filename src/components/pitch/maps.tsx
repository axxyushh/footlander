import type { ReactNode } from "react";
import { formatMinute } from "@/lib/format";
import type { PitchAction, PassNetwork } from "@/server/queries/actions";
import { AttackArrow, Pitch } from "./pitch";

const DEFENSIVE = ["TACKLE", "INTERCEPTION", "CLEARANCE", "BLOCK", "RECOVERY"];

function Figure({ title, note, children, legend, up }: { up?: boolean; title: string; note: string; children: ReactNode; legend?: ReactNode }) {
  return (
    <figure className="min-w-0">
      <figcaption className="mb-3">
        <h3 className="text-lg font-semibold">{title}</h3>
        <p className="text-sm text-muted">{note}</p>
      </figcaption>
      {children}
      <div className="flex flex-wrap items-center justify-between gap-x-6">
        <AttackArrow up={up} />
        {legend ? <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-soft">{legend}</ul> : null}
      </div>
    </figure>
  );
}

function Key({ mark, children }: { mark: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
        {mark}
      </svg>
      {children}
    </li>
  );
}

const COLS = 21;
const ROWS = 14;

/** Counts located actions per 5 m square, then blurs once so single touches do not look like zones. */
export function heatGrid(actions: Pick<PitchAction, "x" | "y">[]): number[][] {
  const grid = Array.from({ length: ROWS }, () => new Array<number>(COLS).fill(0));
  for (const a of actions) {
    const c = Math.min(COLS - 1, Math.floor((a.x / 105) * COLS));
    const r = Math.min(ROWS - 1, Math.floor((a.y / 68) * ROWS));
    grid[r]![c]! += 1;
  }
  return grid.map((row, r) =>
    row.map((_, c) => {
      let sum = 0;
      let weight = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const v = grid[r + dr]?.[c + dc];
          if (v === undefined) continue;
          const w = dr === 0 && dc === 0 ? 4 : dr === 0 || dc === 0 ? 2 : 1;
          sum += v * w;
          weight += w;
        }
      }
      return sum / weight;
    }),
  );
}

export function HeatMap({ actions, matches, title = "Heatmap" }: { actions: PitchAction[]; matches: number; title?: string }) {
  const grid = heatGrid(actions);
  const max = Math.max(...grid.flat(), 0.001);
  return (
    <Figure title={title} note={`Where ${actions.length.toLocaleString("en-GB")} on-ball actions happened, ${matches === 1 ? "in one match" : `across ${matches} matches`}`}>
      <Pitch label={`${title}: ${actions.length} actions by location`}>
        {grid.flatMap((row, r) =>
          row.map((v, c) => (v / max < 0.04 ? null : <rect key={`${r}-${c}`} x={c * 5} y={(r * 68) / ROWS} width={5} height={68 / ROWS} fill="var(--color-lime)" opacity={(0.08 + 0.72 * Math.sqrt(v / max)).toFixed(3)} />)),
        )}
      </Pitch>
    </Figure>
  );
}

export function ShotMap({ shots, title = "Shot map", scope }: { shots: PitchAction[]; title?: string; scope?: string }) {
  const goals = shots.filter((s) => s.success);
  const xg = shots.reduce((t, s) => t + (s.xg ?? 0), 0);
  const located = shots.every((s) => s.xg !== null);
  return (
    <Figure
      up
      title={title}
      note={`${shots.length} shots, ${goals.length} ${goals.length === 1 ? "goal" : "goals"}${located ? `, ${xg.toFixed(1)} expected` : ""}${scope ? `, ${scope}` : ""}`}
      legend={
        <>
          <Key mark={<circle cx="6" cy="6" r="5" fill="var(--color-lime)" />}>Goal</Key>
          <Key mark={<circle cx="6" cy="6" r="4.500" fill="none" stroke="var(--color-soft)" strokeWidth="1.400" />}>No goal</Key>
          <li className="text-muted">Bigger means a better chance</li>
        </>
      }
    >
      <Pitch half label={`${title}: ${shots.length} shots and ${goals.length} goals`}>
        {[...shots].sort((a, b) => Number(a.success) - Number(b.success)).map((s, i) => (
          <circle key={i} cx={Math.max(s.x, 58)} cy={s.y} r={0.5 + Math.sqrt(s.xg ?? 0.05) * 1.7} fill={s.success ? "var(--color-lime)" : "rgb(195 204 198 / .1)"} stroke={s.success ? "var(--color-pitch-ink)" : "var(--color-soft)"} strokeWidth={0.18} strokeOpacity={s.success ? 1 : 0.65}>
            <title>{`${formatMinute(s.minute)} ${s.outcome ?? ""}${s.xg !== null ? `, ${s.xg.toFixed(2)} xG` : ""}`}</title>
          </circle>
        ))}
      </Pitch>
    </Figure>
  );
}

const MAX_LINES = 500;

export function PassMap({ passes, title = "Passing map" }: { passes: PitchAction[]; title?: string }) {
  const shown = passes.slice(0, MAX_LINES);
  const complete = passes.filter((p) => p.success).length;
  return (
    <Figure
      title={title}
      note={`${Math.round((100 * complete) / Math.max(1, passes.length))}% of ${passes.length.toLocaleString("en-GB")} passes completed${passes.length > MAX_LINES ? `. Latest ${MAX_LINES} drawn` : ""}`}
      legend={
        <>
          <Key mark={<path d="M0 6h12" stroke="var(--color-series-1)" strokeWidth="2" />}>Completed</Key>
          <Key mark={<path d="M0 6h12" stroke="var(--color-series-3)" strokeWidth="2" strokeDasharray="3 2" />}>Not completed</Key>
        </>
      }
    >
      <Pitch label={`${title}: ${passes.length} passes`}>
        {shown.map((p, i) => (
          <g key={i} opacity={p.success ? 0.5 : 0.55}>
            <path d={`M${p.x} ${p.y}L${p.endX} ${p.endY}`} stroke={p.success ? "var(--color-series-1)" : "var(--color-series-3)"} strokeWidth={0.28} strokeDasharray={p.success ? undefined : "1 .7"} />
            <circle cx={p.endX ?? 0} cy={p.endY ?? 0} r={0.42} fill={p.success ? "var(--color-series-1)" : "var(--color-series-3)"} />
          </g>
        ))}
      </Pitch>
    </Figure>
  );
}

export function DefensiveMap({ actions }: { actions: PitchAction[] }) {
  const list = actions.filter((a) => DEFENSIVE.includes(a.type));
  const kinds: { types: string[]; label: string; colour: string }[] = [
    { types: ["TACKLE"], label: "Tackle", colour: "var(--color-series-1)" },
    { types: ["INTERCEPTION", "BLOCK"], label: "Interception or block", colour: "var(--color-series-2)" },
    { types: ["CLEARANCE"], label: "Clearance", colour: "var(--color-series-3)" },
    { types: ["RECOVERY"], label: "Recovery", colour: "var(--color-series-4)" },
  ];
  return (
    <Figure title="Defensive actions" note={`${list.length} tackles, interceptions, blocks, clearances and recoveries`} legend={kinds.map((k) => <Key key={k.label} mark={<circle cx="6" cy="6" r="4" fill={k.colour} />}>{k.label}</Key>)}>
      <Pitch label={`Defensive actions: ${list.length}`}>
        {list.slice(0, 800).map((a, i) => (
          <circle key={i} cx={a.x} cy={a.y} r={0.75} fill={kinds.find((k) => k.types.includes(a.type))!.colour} stroke="var(--color-pitch-ink)" strokeWidth={0.2} opacity={0.85}>
            <title>{`${formatMinute(a.minute)} ${a.type.toLowerCase()}`}</title>
          </circle>
        ))}
      </Pitch>
    </Figure>
  );
}

export function TouchMap({ actions }: { actions: PitchAction[] }) {
  return (
    <Figure title="Touch map" note={`Every one of ${actions.length.toLocaleString("en-GB")} located on-ball actions${actions.length > 1_500 ? ". Latest 1,500 drawn" : ""}`}>
      <Pitch label={`Touch map: ${actions.length} actions`}>
        <g fill="var(--color-lime)" opacity={actions.length > 400 ? 0.35 : 0.7}>
          {actions.slice(0, 1_500).map((a, i) => (
            <circle key={i} cx={a.x} cy={a.y} r={0.45} />
          ))}
        </g>
      </Pitch>
    </Figure>
  );
}

export function PassNetworkMap({ network, team }: { network: PassNetwork; team: string }) {
  const at = new Map(network.nodes.map((n) => [n.playerId, n]));
  const top = Math.max(1, ...network.links.map((l) => l.count));
  const most = Math.max(1, ...network.nodes.map((n) => n.passes));
  const links = network.links.filter((l) => l.count >= 3).sort((a, b) => a.count - b.count);
  return (
    <Figure title={`${team} passing network`} note={`Average positions and completed passes until ${network.until >= 200 ? "full-time" : `the first change (${network.until}')`}. Lines show three passes or more`}>
      <Pitch label={`Passing network for ${team}`}>
        {links.map((l) => {
          const a = at.get(l.a);
          const b = at.get(l.b);
          return a && b ? <path key={`${l.a}-${l.b}`} d={`M${a.x} ${a.y}L${b.x} ${b.y}`} stroke="var(--color-series-1)" strokeWidth={0.2 + (1.4 * l.count) / top} opacity={0.25 + (0.6 * l.count) / top} /> : null;
        })}
        {network.nodes.map((n) => (
          <g key={n.playerId}>
            <circle cx={n.x} cy={n.y} r={1.5 + (1.3 * n.passes) / most} fill="var(--color-canvas)" stroke="var(--color-lime)" strokeWidth={0.35} />
            <text x={n.x} y={n.y + 0.75} textAnchor="middle" fontSize={2.1} fontWeight={700} fill="var(--color-text)">{n.shirt ?? ""}</text>
            <text x={n.x} y={n.y + 5} textAnchor="middle" fontSize={2} fill="var(--color-soft)" stroke="var(--color-pitch-ink)" strokeWidth={0.5} paintOrder="stroke">{n.name}</text>
          </g>
        ))}
      </Pitch>
    </Figure>
  );
}

export function NoCoordinates({ what }: { what: string }) {
  return (
    <div className="grid min-h-52 place-items-center rounded-panel border border-dashed border-line-strong bg-pitch-ink px-6 py-10 text-center">
      <div className="max-w-md">
        <p className="font-display text-lg font-semibold">No location data for {what}</p>
        <p className="mt-1 text-soft">Our sources did not record where on the pitch these actions happened, so there is nothing true to draw.</p>
      </div>
    </div>
  );
}
