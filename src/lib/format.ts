const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const number = new Intl.NumberFormat("en-GB");

export const formatDay = (iso: string | null | undefined) => (iso ? day.format(new Date(iso)) : "Unknown date");
export const formatNumber = (n: number) => number.format(n);
export const plural = (n: number, one: string, many = `${one}s`) => `${number.format(n)} ${n === 1 ? one : many}`;

export function ageOn(birth: string | null | undefined, on = new Date()): number | null {
  if (!birth) return null;
  const b = new Date(birth);
  const years = on.getUTCFullYear() - b.getUTCFullYear();
  const before = on.getUTCMonth() < b.getUTCMonth() || (on.getUTCMonth() === b.getUTCMonth() && on.getUTCDate() < b.getUTCDate());
  return before ? years - 1 : years;
}

export function formatMinute(minute: number | null | undefined, added?: number | null): string {
  if (minute === null || minute === undefined) return "";
  return added ? `${minute}+${added}'` : `${minute}'`;
}

export function formatMoney(amount: number, currency = "EUR"): string {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 }).format(amount);
}

export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.round((now - Date.parse(iso)) / 1000);
  if (seconds < 45) return "just now";
  const steps: [number, Intl.RelativeTimeFormatUnit][] = [[60, "second"], [60, "minute"], [24, "hour"], [30, "day"], [12, "month"], [Infinity, "year"]];
  let value = seconds;
  for (const [size, unit] of steps) {
    if (Math.abs(value) < size) return new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(-Math.round(value), unit);
    value /= size;
  }
  return formatDay(iso);
}

export const POSITION_LABEL: Record<string, string> = { GOALKEEPER: "Goalkeeper", DEFENDER: "Defender", MIDFIELDER: "Midfielder", FORWARD: "Forward" };

export function seasonText(startYear: number, split = true): string {
  return split ? `${startYear}/${String((startYear + 1) % 100).padStart(2, "0")}` : String(startYear);
}
