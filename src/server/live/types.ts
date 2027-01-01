import type { EventType, FixtureStatus } from "@/generated/prisma/client";

/** Internal IDs only. A provider adapter resolves its own IDs before building one of these. */
export interface LiveEvent {
  /** Stable for the same real event across deliveries, even if its minute is corrected. */
  key: string;
  type: EventType;
  minute: number | null;
  addedMinute: number | null;
  teamId: number | null;
  playerId: number | null;
  relatedPlayerId: number | null;
  detail: string | null;
}

export interface LivePlayer {
  playerId: number;
  teamId: number;
  started: boolean;
  shirtNumber: number | null;
  position: string | null;
  gridSlot: number | null;
  minuteOn: number | null;
  minuteOff: number | null;
  minutes: number | null;
  goals: number;
  assists: number | null;
  yellowCards: number | null;
  redCards: number | null;
  metrics: Record<string, number>;
}

/** The complete state of a match as one provider saw it at one moment. */
export interface LiveSnapshot {
  fixtureId: number;
  observedAt: Date;
  status: FixtureStatus;
  period: string | null;
  minute: number | null;
  addedMinute: number | null;
  homeGoals: number;
  awayGoals: number;
  homePens?: number | null;
  awayPens?: number | null;
  /** The complete event list. Left out by providers that only supply scores, so stored events are kept. */
  events?: LiveEvent[];
  teamStats?: { teamId: number; formation: string | null; metrics: Record<string, number> }[];
  players?: LivePlayer[];
}

export interface LiveProvider {
  readonly key: string;
  /** Every match the provider considers in play, plus any that finished since the last call. */
  poll(): Promise<LiveSnapshot[]>;
}
