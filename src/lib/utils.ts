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

/** Search params as plain strings, taking the first of any repeated key. */
export async function plainParams(searchParams: SearchParams): Promise<Record<string, string | undefined>> {
  return Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, first(v)]));
}

/** 1st, 2nd, 3rd, 11th. */
export function ordinal(n: number): string {
  const rule = new Intl.PluralRules("en", { type: "ordinal" }).select(n);
  return `${n}${{ one: "st", two: "nd", few: "rd", other: "th", zero: "th", many: "th" }[rule]}`;
}
