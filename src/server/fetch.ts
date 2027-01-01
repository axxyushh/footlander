/** Retries server errors and rate limits with growing pauses. Other answers are returned as they are. */
export async function fetchWithRetry(url: string, init: RequestInit = {}, attempts = 4): Promise<Response> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(120_000) });
      if (res.ok || (res.status < 500 && res.status !== 429)) return res;
      last = new Error(`${res.status} from ${url}`);
    } catch (err) {
      last = err;
    }
    await new Promise((r) => setTimeout(r, 500 * 2 ** i + Math.random() * 250));
  }
  throw last instanceof Error ? last : new Error(String(last));
}
