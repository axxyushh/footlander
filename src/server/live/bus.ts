import type { Redis } from "ioredis";
import type { FixtureDto, LiveState } from "../queries/fixtures";
import { env } from "@/lib/env";
import { createRedis, readyRedis } from "../redis";

export type LiveMessage = { kind: "match"; state: LiveState } | { kind: "score"; fixture: FixtureDto };

const channelFor = (fixtureId: number) => `fl:live:${fixtureId}`;
const ALL = "fl:live:all";

/** Called by the worker after a snapshot is stored. */
export async function publishState(state: LiveState): Promise<void> {
  const client = await readyRedis();
  if (!client) return;
  await client.publish(channelFor(state.fixture.id), JSON.stringify({ kind: "match", state } satisfies LiveMessage));
  await client.publish(ALL, JSON.stringify({ kind: "score", fixture: state.fixture } satisfies LiveMessage));
}

type Listener = (message: string) => void;

/**
 * One Redis subscription per web process, shared by every connected browser. However many people
 * watch a match, neither the database nor the football API sees more than one reader.
 */
class Hub {
  private client: Redis | null = null;
  private readonly listeners = new Map<string, Set<Listener>>();

  subscribe(target: number | "all", listener: Listener): () => void {
    const channel = target === "all" ? ALL : channelFor(target);
    if (!this.client) {
      this.client = createRedis();
      this.client.on("message", (ch: string, message: string) => {
        for (const l of this.listeners.get(ch) ?? []) l(message);
      });
    }
    let set = this.listeners.get(channel);
    if (!set) {
      this.listeners.set(channel, (set = new Set()));
      void this.client.subscribe(channel);
    }
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0) {
        this.listeners.delete(channel);
        void this.client?.unsubscribe(channel);
      }
    };
  }

  get connections(): number {
    return [...this.listeners.values()].reduce((n, s) => n + s.size, 0);
  }
}

const store = globalThis as unknown as { __footlanderHub?: Hub };
export const hub = () => (store.__footlanderHub ??= new Hub());
/** A REDIS_URL with nothing behind it must not promise live updates: the browser would wait for ever. */
export const realtimeAvailable = async () => Boolean(env().REDIS_URL) && (await readyRedis(1_000)) !== null;
