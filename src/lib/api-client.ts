export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields: { field: string; message: string }[] = [],
  ) {
    super(message);
  }
}

export interface ApiResult<T> {
  data: T;
  meta?: { page: number; pageCount: number; total: number } & Record<string, unknown>;
}

/** Browser helper for /api/v1. Throws with the server's own message, ready to show. */
export async function api<T>(path: string, init: Omit<RequestInit, "body"> & { body?: unknown } = {}): Promise<ApiResult<T>> {
  const { body, ...rest } = init;
  const res = await fetch(path, {
    ...rest,
    ...(body === undefined ? {} : { method: rest.method ?? "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
  });
  const json = (await res.json().catch(() => null)) as (ApiResult<T> & { error?: { message: string; details?: { field: string; message: string }[] } }) | null;
  if (!res.ok || !json) {
    const details = Array.isArray(json?.error?.details) ? json.error.details : [];
    throw new ApiClientError(res.status, details[0]?.message ?? json?.error?.message ?? "Can't reach Footlander. Check your connection and try again.", details);
  }
  return json;
}

export const errorText = (err: unknown) => (err instanceof ApiClientError ? err.message : "Can't reach Footlander. Check your connection and try again.");
