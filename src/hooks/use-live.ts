"use client";

import { useEffect, useRef, useState } from "react";

export type Connection = "connecting" | "open" | "reconnecting" | "polling";

/**
 * Follows a server-sent event stream. The browser reconnects by itself and the server's first
 * message is always the current state, so nothing is missed. If streaming is not available,
 * `poll` refreshes from Footlander's own API instead.
 */
export function useLive<M>(url: string | null, onMessage: (message: M) => void, poll: () => Promise<void>, pollMs = 20_000): Connection {
  const [state, setState] = useState<Connection>("connecting");
  const handler = useRef(onMessage);
  const poller = useRef(poll);
  useEffect(() => {
    handler.current = onMessage;
    poller.current = poll;
  });
  useEffect(() => {
    if (!url) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    let failures = 0;
    const source = new EventSource(url);
    source.onopen = () => {
      failures = 0;
      setState("open");
    };
    source.onmessage = (e: MessageEvent<string>) => handler.current(JSON.parse(e.data) as M);
    source.onerror = () => {
      failures += 1;
      // CLOSED means the server refused (no Redis, too many viewers), so the browser will not retry.
      if (source.readyState === EventSource.CLOSED || failures > 5) {
        source.close();
        setState("polling");
        timer ??= setInterval(() => void poller.current().catch(() => undefined), pollMs);
      } else setState("reconnecting");
    };
    return () => {
      source.close();
      clearInterval(timer);
    };
  }, [url, pollMs]);
  return state;
}
