import type { ActionType, EventType } from "@/generated/prisma/client";

/** The parts of StatsBomb's event format that Footlander reads. */
export interface SbEvent {
  id: string;
  index: number;
  period: number;
  minute: number;
  second: number;
  type: { name: string };
  possession: number;
  team: { id: number };
  player?: { id: number; name: string };
  location?: number[];
  related_events?: string[];
  pass?: {
    recipient?: { id: number };
    end_location: number[];
    outcome?: { name: string };
    height?: { name: string };
    type?: { name: string };
    cross?: boolean;
    shot_assist?: boolean;
    goal_assist?: boolean;
    assisted_shot_id?: string;
    aerial_won?: boolean;
  };
  shot?: { statsbomb_xg: number; end_location: number[]; outcome: { name: string }; type: { name: string }; body_part: { name: string }; key_pass_id?: string; aerial_won?: boolean };
  carry?: { end_location: number[] };
  dribble?: { outcome: { name: string } };
  duel?: { type: { name: string }; outcome?: { name: string } };
  goalkeeper?: { type: { name: string } };
  clearance?: { aerial_won?: boolean };
  miscontrol?: { aerial_won?: boolean };
  interception?: { outcome?: { name: string } };
  foul_committed?: { card?: { name: string } };
  bad_behaviour?: { card?: { name: string } };
  substitution?: { replacement: { id: number } };
  tactics?: { formation: number; lineup: { player: { id: number }; position: { id: number; name: string }; jersey_number: number }[] };
}

export interface SbLineup {
  team_id: number;
  lineup: { player_id: number; player_name: string; player_nickname: string | null; jersey_number: number; country?: { name: string }; positions: { position: string }[] }[];
}

export interface ParsedPlayer {
  playerId: number;
  teamId: number;
  started: boolean;
  shirtNumber: number;
  position: string | null;
  gridSlot: number | null;
  minuteOn: number | null;
  minuteOff: number | null;
  minutes: number | null;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  metrics: Record<string, number>;
}

export interface ParsedAction {
  teamId: number;
  playerId: number | null;
  recipientId: number | null;
  type: ActionType;
  sequence: number;
  possession: number;
  minute: number;
  x: number;
  y: number;
  endX: number | null;
  endY: number | null;
  success: boolean | null;
  outcome: string | null;
  detail: string | null;
  xg: number | null;
}

export interface ParsedEvent {
  key: string;
  sequence: number;
  type: EventType;
  minute: number;
  addedMinute: number | null;
  teamId: number;
  playerId: number | null;
  relatedPlayerId: number | null;
  detail: string | null;
  homeScore: number | null;
  awayScore: number | null;
  shot?: { x: number; y: number; xg: number; bodyPart: string; type: string };
}

export interface ParsedMatch {
  players: ParsedPlayer[];
  actions: ParsedAction[];
  events: ParsedEvent[];
  teams: Record<number, { formation: string | null; metrics: Record<string, number> }>;
}

const SHOOTOUT = 5;
const PERIOD_END: Record<number, number> = { 1: 45, 2: 90, 3: 105, 4: 120 };
const X = 105 / 120;
const Y = 68 / 80;
const round = (v: number) => Math.round(v * 100) / 100;

/** StatsBomb's 120 × 80 grid to metres. Both already have the acting team attacking to the right. */
export function toMetres(loc: number[]): [number, number] {
  return [round(Math.min(120, Math.max(0, loc[0]!)) * X), round(Math.min(80, Math.max(0, loc[1]!)) * Y)];
}

/** Minute as shown on a scoreboard: the 46th minute of the first half is 45+1. */
export function clock(e: Pick<SbEvent, "minute" | "period">): { minute: number; addedMinute: number | null } {
  const end = PERIOD_END[e.period] ?? 120;
  const shown = e.minute + 1;
  return shown > end ? { minute: end, addedMinute: shown - end } : { minute: shown, addedMinute: null };
}

const DEFENSIVE: Record<string, ActionType> = {
  Interception: "INTERCEPTION", Clearance: "CLEARANCE", Block: "BLOCK", "Ball Recovery": "RECOVERY", "Foul Committed": "FOUL",
};
/** Events where the player acts on the ball. Counted as "on-ball actions". */
const ON_BALL = new Set(["Pass", "Shot", "Dribble", "Interception", "Clearance", "Block", "Ball Recovery", "Duel", "Miscontrol", "Dispossessed", "Goal Keeper"]);

export function parseMatch(events: SbEvent[], lineups: SbLineup[], homeId: number, awayId: number): ParsedMatch {
  const players = new Map<number, ParsedPlayer>();
  const teams: ParsedMatch["teams"] = { [homeId]: { formation: null, metrics: {} }, [awayId]: { formation: null, metrics: {} } };
  const actions: ParsedAction[] = [];
  const out: ParsedEvent[] = [];
  const byId = new Map(events.map((e) => [e.id, e]));
  const fullTime = events.some((e) => e.period === 3 || e.period === 4) ? 120 : 90;
  const score = { [homeId]: 0, [awayId]: 0 } as Record<number, number>;
  const other = (id: number) => (id === homeId ? awayId : homeId);

  for (const side of lineups) {
    for (const p of side.lineup) {
      players.set(p.player_id, {
        playerId: p.player_id, teamId: side.team_id, started: false, shirtNumber: p.jersey_number, position: p.positions[0]?.position ?? null, gridSlot: null,
        minuteOn: null, minuteOff: null, minutes: null, goals: 0, assists: 0, yellowCards: 0, redCards: 0, metrics: {},
      });
    }
  }
  const bump = (e: SbEvent, key: string, by = 1) => {
    const p = e.player && players.get(e.player.id);
    if (p) p.metrics[key] = (p.metrics[key] ?? 0) + by;
    const t = teams[e.team.id];
    if (t) t.metrics[key] = (t.metrics[key] ?? 0) + by;
  };
  const possessionSeconds = { [homeId]: 0, [awayId]: 0 } as Record<number, number>;

  for (const [i, e] of events.entries()) {
    const p = e.player ? players.get(e.player.id) : undefined;
    const type = e.type.name;
    if (type === "Starting XI" && e.tactics) {
      teams[e.team.id]!.formation = String(e.tactics.formation).split("").join("-");
      for (const l of e.tactics.lineup) {
        const s = players.get(l.player.id);
        if (s) Object.assign(s, { started: true, minuteOn: 0, position: l.position.name, gridSlot: l.position.id });
      }
      continue;
    }
    if (e.period === SHOOTOUT) continue;
    const at = clock(e);
    const event = (t: EventType, extra: Partial<ParsedEvent> = {}): ParsedEvent => ({
      key: e.id, sequence: e.index, type: t, ...at, teamId: e.team.id, playerId: e.player?.id ?? null, relatedPlayerId: null, detail: null, homeScore: null, awayScore: null, ...extra,
    });
    const action = (t: ActionType, extra: Partial<ParsedAction> = {}) => {
      if (!e.location) return;
      const [x, y] = toMetres(e.location);
      actions.push({
        teamId: e.team.id, playerId: e.player?.id ?? null, recipientId: null, type: t, sequence: e.index, possession: e.possession, minute: at.minute,
        x, y, endX: null, endY: null, success: null, outcome: null, detail: null, xg: null, ...extra,
      });
    };
    const next = events[i + 1];
    if (next && next.period === e.period) {
      const gap = next.minute * 60 + next.second - (e.minute * 60 + e.second);
      if (gap > 0 && gap < 15) possessionSeconds[e.team.id] = (possessionSeconds[e.team.id] ?? 0) + gap;
    }
    if (ON_BALL.has(type)) bump(e, "touches");
    if (e.pass?.aerial_won || e.shot?.aerial_won || e.clearance?.aerial_won || e.miscontrol?.aerial_won) {
      bump(e, "aerials");
      bump(e, "aerialsWon");
      bump(e, "duels");
      bump(e, "duelsWon");
    }

    if (e.pass) {
      // StatsBomb records an outcome only when a pass fails.
      const failed = e.pass.outcome?.name;
      bump(e, "passes");
      if (!failed) bump(e, "passesCompleted");
      if (e.pass.type?.name === "Corner") bump(e, "corners");
      if (e.pass.shot_assist || e.pass.goal_assist) {
        const shot = byId.get(e.pass.assisted_shot_id ?? "");
        bump(e, "keyPasses");
        bump(e, "xa", shot?.shot?.statsbomb_xg ?? 0);
        if (e.pass.goal_assist && p) p.assists += 1;
      }
      const [endX, endY] = toMetres(e.pass.end_location);
      action("PASS", { recipientId: e.pass.recipient?.id ?? null, endX, endY, success: !failed, outcome: failed ?? "Complete", detail: e.pass.type?.name ?? (e.pass.cross ? "Cross" : null) });
    } else if (e.shot) {
      const goal = e.shot.outcome.name === "Goal";
      const onTarget = goal || e.shot.outcome.name === "Saved" || e.shot.outcome.name === "Saved to Post";
      const penalty = e.shot.type.name === "Penalty";
      const assist = byId.get(e.shot.key_pass_id ?? "");
      bump(e, "shots");
      bump(e, "xg", e.shot.statsbomb_xg);
      if (onTarget) bump(e, "shotsOnTarget");
      if (penalty) {
        bump(e, "penaltiesTaken");
        if (goal) bump(e, "penaltiesScored");
      }
      const [x, y] = toMetres(e.location!);
      const [endX, endY] = toMetres(e.shot.end_location);
      action("SHOT", { recipientId: assist?.player?.id ?? null, endX, endY, success: goal, outcome: e.shot.outcome.name, detail: `${e.shot.type.name}, ${e.shot.body_part.name}`, xg: e.shot.statsbomb_xg });
      const shot = { x, y, xg: e.shot.statsbomb_xg, bodyPart: e.shot.body_part.name, type: e.shot.type.name };
      if (goal) {
        score[e.team.id]! += 1;
        if (p) p.goals += 1;
        out.push(event(penalty ? "PENALTY_GOAL" : "GOAL", { relatedPlayerId: assist?.pass?.goal_assist ? (assist.player?.id ?? null) : null, homeScore: score[homeId]!, awayScore: score[awayId]!, shot }));
      } else if (penalty) out.push(event("PENALTY_MISSED", { detail: e.shot.outcome.name.toLowerCase() }));
    } else if (type === "Own Goal Against") {
      score[other(e.team.id)]! += 1;
      out.push(event("OWN_GOAL", { homeScore: score[homeId]!, awayScore: score[awayId]! }));
    } else if (e.carry && e.location) {
      const [x, y] = toMetres(e.location);
      const [endX, endY] = toMetres(e.carry.end_location);
      if (Math.hypot(endX - x, endY - y) >= 8) action("CARRY", { endX, endY, success: true });
    } else if (e.dribble) {
      const won = e.dribble.outcome.name === "Complete";
      bump(e, "dribbles");
      if (won) bump(e, "dribblesCompleted");
      action("TOUCH", { success: won, detail: "Dribble" });
    } else if (e.duel) {
      if (e.duel.type.name === "Tackle") {
        const won = /Won|Success/.test(e.duel.outcome?.name ?? "");
        bump(e, "tackles");
        bump(e, "duels");
        if (won) bump(e, "duelsWon");
        action("TACKLE", { success: won });
      } else {
        bump(e, "aerials");
        bump(e, "duels");
        action("TOUCH", { success: false, detail: "Aerial duel" });
      }
    } else if (e.goalkeeper) {
      if (/^(Shot Saved|Penalty Saved|Shot Saved to Post|Saved to Post)/.test(e.goalkeeper.type.name)) bump(e, "saves");
      if (/Goal Conceded/.test(e.goalkeeper.type.name)) bump(e, "goalsConceded");
      action("TOUCH", { detail: "Goalkeeper" });
    } else if (DEFENSIVE[type]) {
      const key = { Interception: "interceptions", Clearance: "clearances", Block: "blocks", "Ball Recovery": "recoveries", "Foul Committed": "foulsCommitted" }[type]!;
      bump(e, key);
      action(DEFENSIVE[type]);
    } else if (type === "Miscontrol" || type === "Dispossessed") {
      action("TOUCH", { success: false, detail: type });
    } else if (type === "Foul Won") bump(e, "foulsSuffered");
    else if (type === "Offside") bump(e, "offsides");
    else if (e.substitution) {
      const on = players.get(e.substitution.replacement.id);
      if (p) p.minuteOff = Math.min(at.minute, fullTime);
      if (on) on.minuteOn = Math.min(at.minute, fullTime);
      out.push(event("SUBSTITUTION", { playerId: e.substitution.replacement.id, relatedPlayerId: e.player?.id ?? null }));
    } else if (type === "Half End" && e.team.id === homeId) {
      const text: Record<number, string> = { 1: "Half-time", 2: fullTime === 120 ? "End of normal time" : "Full-time", 3: "Extra time half-time", 4: "End of extra time" };
      out.push(event("PERIOD", { playerId: null, detail: text[e.period] ?? null, homeScore: score[homeId]!, awayScore: score[awayId]! }));
    }

    const card = e.foul_committed?.card?.name ?? e.bad_behaviour?.card?.name;
    if (card && p) {
      if (card === "Yellow Card") p.yellowCards += 1;
      else {
        p.redCards += 1;
        p.minuteOff = at.minute;
        if (card === "Second Yellow") p.yellowCards += 1;
      }
      const key = card === "Yellow Card" ? "yellowCards" : "redCards";
      teams[e.team.id]!.metrics[key] = (teams[e.team.id]!.metrics[key] ?? 0) + 1;
      out.push({ ...event(card === "Yellow Card" ? "YELLOW_CARD" : card === "Second Yellow" ? "SECOND_YELLOW" : "RED_CARD"), key: `${e.id}:card` });
    }
  }

  for (const p of players.values()) {
    if (p.minuteOn !== null) p.minutes = Math.max(1, (p.minuteOff ?? fullTime) - p.minuteOn);
    // Everything below is counted for every player on the pitch, so an absent key is a true zero.
    if (p.minutes !== null) {
      const keeper = p.position === "Goalkeeper";
      for (const k of ["passes", "passesCompleted", "keyPasses", "xa", "shots", "shotsOnTarget", "xg", "tackles", "interceptions", "clearances", "blocks", "recoveries", "duels", "duelsWon", "aerials", "aerialsWon", "dribbles", "dribblesCompleted", "touches", "foulsCommitted", "foulsSuffered", ...(keeper ? ["saves", "goalsConceded"] : [])]) {
        p.metrics[k] ??= 0;
      }
      if (keeper) p.metrics.cleanSheets = p.minutes >= 60 && score[other(p.teamId)] === 0 ? 1 : 0;
      else {
        delete p.metrics.saves;
        delete p.metrics.goalsConceded;
      }
      for (const k of ["xa", "xg"]) p.metrics[k] = round(p.metrics[k]! * 10) / 10;
      delete p.metrics.corners;
      delete p.metrics.offsides;
    }
  }
  const totalSeconds = possessionSeconds[homeId]! + possessionSeconds[awayId]!;
  for (const id of [homeId, awayId]) {
    const m = teams[id]!.metrics;
    if (m.xg !== undefined) m.xg = round(m.xg);
    delete m.xa;
    if (totalSeconds) m.possession = Math.round((1000 * possessionSeconds[id]!) / totalSeconds) / 10;
  }
  return { players: [...players.values()], actions, events: out, teams };
}
