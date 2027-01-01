/* eslint-disable @next/next/no-img-element -- local SVG flags gain nothing from the image optimiser */
import { initials } from "@/lib/text";
import { cn } from "@/lib/utils";
import { Portrait } from "../players/portrait";

export function Flag({ code, name, className }: { code: string | null | undefined; name?: string | null; className?: string }) {
  if (!code) return null;
  return <img src={`/flags/${code}.svg`} alt={name ?? ""} width={20} height={15} loading="lazy" decoding="async" className={cn("inline-block h-[0.9375rem] w-5 shrink-0 rounded-[2px] object-cover", className)} />;
}

const HEX = /^[0-9a-f]{6}$/i;

function luminance(hex: string): number {
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export interface CrestTeam {
  name: string;
  shortName?: string;
  colour?: string | null;
  altColour?: string | null;
  badgeUrl?: string | null;
  kind?: string;
  countryCode?: string | null;
}

/** Artwork drawn in white, which needs a dark tile to be seen: Juventus. */
const WHITE_BADGES = /\/uxf0gr1742983727\.png/;

/**
 * A club's own badge where a connected source supplies one, shown unaltered on a light tile because
 * many are dark. Otherwise, or if it does not load, a plain shield in the club's colours. National
 * teams show their flag.
 */
export function Crest({ team, size = 28, className }: { team: CrestTeam; size?: number; className?: string }) {
  if (team.kind === "NATIONAL" && team.countryCode) {
    return <img src={`/flags/${team.countryCode}.svg`} alt="" width={size} height={Math.round(size * 0.75)} loading="lazy" className={cn("shrink-0 rounded-[3px] object-cover", className)} style={{ width: size, height: size * 0.75 }} />;
  }
  const main = team.colour && HEX.test(team.colour) ? team.colour : "2F5D46";
  const alt = team.altColour && HEX.test(team.altColour) ? team.altColour : "E8EDE9";
  const ink = luminance(main) > 0.4 ? "101312" : "FFFFFF";
  const text = initials(team.shortName ?? team.name);
  const shield = (
    <svg viewBox="0 0 40 44" width={size} height={size * 1.1} aria-hidden className={cn("shrink-0", className)}>
      <path d="M3 3h34v22c0 9-8 14-17 17.5C11 39 3 34 3 25Z" fill={`#${main}`} stroke={`#${alt}`} strokeWidth="2.5" />
      <text x="20" y="26" textAnchor="middle" fontSize={text.length > 2 ? 12 : 15} fontWeight="700" fill={`#${ink}`} fontFamily="var(--font-display)">
        {text}
      </text>
    </svg>
  );
  if (!team.badgeUrl) return shield;
  // TheSportsDB keeps ready-made sizes, 100 and 200 pixels wide.
  const src = /thesportsdb\.com/.test(team.badgeUrl) ? `${team.badgeUrl}/${size > 24 ? "small" : "tiny"}` : team.badgeUrl;
  return (
    <Portrait src={src} name="" className={cn("shrink-0 object-contain", WHITE_BADGES.test(src) ? "bg-[#101312] ring-1 ring-line ring-inset" : "bg-[#f1f4ef]", size >= 60 ? "rounded-panel p-2" : size > 24 ? "rounded-control p-[3px]" : "rounded-[3px] p-px", className)} style={{ width: size * 1.1, height: size * 1.1 }}>{shield}</Portrait>
  );
}
