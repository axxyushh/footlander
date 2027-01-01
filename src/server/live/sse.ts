import { hub, realtimeAvailable, type LiveMessage } from "./bus";

const MAX_CONNECTIONS = 5_000;
const HEARTBEAT_MS = 20_000;

/**
 * Server-Sent Events stream. The first message is the current state, so a browser that
 * reconnects is caught up at once and needs no event history.
 */
export async function liveStream(request: Request, target: number | "all", initial: () => Promise<LiveMessage[]>): Promise<Response> {
  // No Redis: 204 tells the browser not to reconnect, and the page falls back to refreshing itself.
  if (!(await realtimeAvailable())) return new Response(null, { status: 204 });
  if (hub().connections >= MAX_CONNECTIONS) return Response.json({ error: { code: "busy", message: "Too many live viewers right now." } }, { status: 503, headers: { "retry-after": "30" } });
  const encoder = new TextEncoder();
  let cleanup = () => undefined as void;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          cleanup();
        }
      };
      const unsubscribe = hub().subscribe(target, (message) => send(`data: ${message}\n\n`));
      const beat = setInterval(() => send(": keep-alive\n\n"), HEARTBEAT_MS);
      let closed = false;
      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(beat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          /* already closed by the client */
        }
      };
      request.signal.addEventListener("abort", cleanup);
      send("retry: 3000\n\n");
      for (const m of await initial()) send(`data: ${JSON.stringify(m)}\n\n`);
    },
    cancel: () => cleanup(),
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no", connection: "keep-alive" } });
}
