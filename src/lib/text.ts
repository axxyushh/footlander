const SPECIAL: Record<string, string> = {
  ø: "o", đ: "d", ð: "d", ł: "l", ß: "ss", æ: "ae", œ: "oe", ı: "i", þ: "th", ħ: "h", ə: "e", "'": "", "’": "", "ʼ": "", "`": "", ".": "",
};

/** Lower-case ASCII with single spaces. Used for search and identity matching. */
export function fold(value: string): string {
  return value
    .toLowerCase()
    .replace(/[øđðłßæœıþħə'’ʼ`.]/g, (c) => SPECIAL[c] ?? c)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function slugify(value: string): string {
  return fold(value).replace(/ /g, "-") || "unknown";
}

export function initials(name: string): string {
  const words = name.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  if (words.length <= 1) return name.slice(0, 3).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}
