type Handler = (request: Request, segment: { params: Promise<Record<string, string>> }) => Promise<Response>;

/** Calls a route handler the way the server would, from our own origin unless told otherwise. */
export async function call(handler: Handler, options: { method?: string; path?: string; params?: Record<string, string>; body?: unknown; origin?: string | null } = {}) {
  const method = options.method ?? (options.body === undefined ? "GET" : "POST");
  const headers = new Headers({ host: "localhost:3000", "x-real-ip": `10.0.0.${Math.floor(Math.random() * 250)}` });
  if (options.origin !== null) headers.set("origin", options.origin ?? "http://localhost:3000");
  const response = await handler(new Request(`http://localhost:3000${options.path ?? "/api/v1/test"}`, { method, headers, ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }) }), { params: Promise.resolve(options.params ?? {}) });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- response shapes are what the tests assert
  return { status: response.status, headers: response.headers, json: (await response.json()) as any };
}
