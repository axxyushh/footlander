import { cn } from "@/lib/utils";

const HEX = /^[0-9a-f]{6}$/i;
export const kitColour = (c: string | null | undefined, fallback: string) => (c && HEX.test(c) ? `#${c}` : fallback);

function isLight(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150;
}

/**
 * Stands in for a portrait. None of the open sources license player photographs, so the card
 * shows the back of a plain shirt in the team's colours with the player's number.
 */
export function Kit({ colour, altColour, number, surname, className }: { colour: string | null | undefined; altColour: string | null | undefined; number: number | null; surname: string; className?: string }) {
  const main = kitColour(colour, "#2b6a49");
  const trim = kitColour(altColour, "#dfe8e1");
  const ink = Math.abs(Number(isLight(main)) - Number(isLight(trim))) === 1 ? trim : isLight(main) ? "#101312" : "#ffffff";
  const name = surname.toUpperCase();
  return (
    <svg viewBox="0 0 200 190" aria-hidden className={cn("block", className)}>
      <path d="M72 14c8 9 48 9 56 0l34 13 30 46-27 19-13-17v112H48V75L35 92 8 73l30-46Z" fill={main} stroke="rgb(255 255 255 / .14)" />
      <path d="M72 14c8 9 48 9 56 0l6 2.400c-10 15-58 15-68 0Z" fill={trim} />
      <path d="m8 73 27 19 5-6.500L12.500 66Zm184 0-27 19-5-6.500 27.500-19.500Z" fill={trim} />
      <path d="M48 75v112h12V60Zm104 0v112h-12V60Z" fill="rgb(0 0 0 / .13)" />
      <text x="100" y="62" textAnchor="middle" fill={ink} fontFamily="var(--font-display)" fontWeight="600" fontSize={name.length > 11 ? 10.5 : name.length > 8 ? 12.5 : 15} letterSpacing=".6">
        {name.length > 15 ? `${name.slice(0, 14)}.` : name}
      </text>
      {number !== null ? (
        <text x="100" y="142" textAnchor="middle" fill={ink} fontFamily="var(--font-display)" fontWeight="700" fontSize="82">
          {number}
        </text>
      ) : (
        <path d="M100 86v52M74 112h52" stroke={ink} strokeOpacity=".25" strokeWidth="2" />
      )}
    </svg>
  );
}

export const surnameOf = (name: string) => {
  const parts = name.trim().split(/\s+/);
  const particle = parts.findIndex((p, i) => i > 0 && /^(van|von|de|der|den|di|da|dos|del|ter|ten|el|al|bin|le|la|mac|mc|st)$/i.test(p));
  return particle > 0 ? parts.slice(particle).join(" ") : (parts.at(-1) ?? name);
};
