import { fold } from "@/lib/text";

const FOOTBALL_NAMES: Record<string, string> = {
  england: "gb-eng", scotland: "gb-sct", wales: "gb-wls", "northern ireland": "gb-nir", ireland: "ie", "republic of ireland": "ie",
  usa: "us", "united states": "us", "korea republic": "kr", "south korea": "kr", "korea dpr": "kp", "north korea": "kp",
  "ivory coast": "ci", "cote divoire": "ci", "cote d ivoire": "ci", "czech republic": "cz", czechia: "cz", turkey: "tr", turkiye: "tr",
  "dr congo": "cd", "congo dr": "cd", "democratic republic of the congo": "cd", congo: "cg", "cape verde": "cv", "cape verde islands": "cv", "cabo verde": "cv",
  "bosnia and herzegovina": "ba", "bosnia herzegovina": "ba", "china pr": "cn", china: "cn", "hong kong": "hk", macau: "mo", palestine: "ps",
  kosovo: "xk", "north macedonia": "mk", macedonia: "mk", eswatini: "sz", swaziland: "sz", "trinidad and tobago": "tt", "st kitts and nevis": "kn",
  "saint kitts and nevis": "kn", "st lucia": "lc", "saint lucia": "lc", "st vincent and the grenadines": "vc", "antigua and barbuda": "ag", "sao tome and principe": "st",
  myanmar: "mm", "chinese taipei": "tw", taiwan: "tw", "us virgin islands": "vi", "british virgin islands": "vg", "ir iran": "ir", iran: "ir", "east timor": "tl",
  "timor leste": "tl", gambia: "gm", "the gambia": "gm", bahamas: "bs", tahiti: "pf", "faroe islands": "fo", "brunei darussalam": "bn", "kyrgyz republic": "kg",
  world: "un", europe: "eu", "united arab emirates": "ae", syria: "sy", russia: "ru", vietnam: "vn", laos: "la", moldova: "md", tanzania: "tz", curacao: "cw",
  "turks and caicos islands": "tc", "cook islands": "ck", "solomon islands": "sb", "papua new guinea": "pg", reunion: "re", "saint martin": "mf", "sint maarten": "sx",
};

const byName = new Map<string, string>(Object.entries(FOOTBALL_NAMES));
const regions = new Intl.DisplayNames(["en"], { type: "region" });
for (let a = 65; a <= 90; a++) {
  for (let b = 65; b <= 90; b++) {
    const code = String.fromCharCode(a, b);
    const name = regions.of(code);
    if (name && name !== code) {
      const key = fold(name);
      if (!byName.has(key) && !["GB", "EU", "UN", "ZZ", "XA", "XB", "EZ", "SU", "DD", "YU", "CS"].includes(code)) byName.set(key, code.toLowerCase());
    }
  }
}

/** flag-icons code for a country name. Null for dissolved states, which have no current flag. */
export function countryCode(name: string | null | undefined): string | null {
  return name ? (byName.get(fold(name)) ?? null) : null;
}
