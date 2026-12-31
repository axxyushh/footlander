import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Keeps current filters and changes some. Null, undefined and "" remove a key. */
export function withParams(path: string, current: Record<string, string | string[] | undefined>, changes: Record<string, string | number | null | undefined>): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(current)) if (typeof v === "string" && v && !(k in changes)) params.set(k, v);
  for (const [k, v] of Object.entries(changes)) if (v !== null && v !== undefined && v !== "") params.set(k, String(v));
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
