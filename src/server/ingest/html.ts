/** Just enough HTML reading for Wikipedia's rendered pages, which are always well formed. */
export interface Node { tag: string; attrs: string; kids: (Node | string)[] }

const VOID = new Set(["br", "img", "hr", "wbr", "input", "link", "meta", "col", "source", "area"]);
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—" };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? all;
    const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });

export function parseHtml(html: string): Node {
  const root: Node = { tag: "root", attrs: "", kids: [] };
  const stack = [root];
  for (const m of html.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<(\/?)([a-z][a-z0-9-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|([^<]+)/gi)) {
    const top = stack[stack.length - 1]!;
    if (m[4] !== undefined) {
      top.kids.push(decode(m[4]));
      continue;
    }
    const tag = m[2]!.toLowerCase();
    if (m[1]) {
      const at = stack.findLastIndex((n) => n.tag === tag);
      if (at > 0) stack.length = at;
      continue;
    }
    const node: Node = { tag, attrs: m[3]!, kids: [] };
    top.kids.push(node);
    if (!VOID.has(tag) && !node.attrs.endsWith("/")) stack.push(node);
  }
  return root;
}

export const attr = (n: Node, name: string): string | null => {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(n.attrs);
  return m ? decode(m[1] ?? m[2] ?? "") : null;
};

export function findAll(n: Node, test: (n: Node) => boolean): Node[] {
  const out: Node[] = [];
  const walk = (x: Node) => {
    for (const k of x.kids) {
      if (typeof k === "string") continue;
      if (test(k)) out.push(k);
      walk(k);
    }
  };
  walk(n);
  return out;
}

/** Footnotes, hidden sort keys and struck-out values are not part of what the page says. */
const unseen = (n: Node) => ["sup", "style", "script", "s", "del"].includes(n.tag) || /display:\s*none/i.test(n.attrs) || /\bsortkey\b/.test(attr(n, "class") ?? "");

export function text(n: Node | string): string {
  const raw = (x: Node | string): string => {
    if (typeof x === "string") return x;
    if (unseen(x)) return "";
    if (x.tag === "br") return "\n";
    const inner = x.kids.map(raw).join("");
    return x.tag === "li" ? `\n${inner}\n` : inner;
  };
  return raw(n).replace(/[^\S\n]+/g, " ").replace(/ ?\n[\n ]*/g, "\n").trim();
}

/** A table as rows of cells, with cells that span several rows or columns repeated. */
export function grid(table: Node): Node[][] {
  const out: Node[][] = [];
  const rows = findAll(table, (n) => n.tag === "tr");
  rows.forEach((row, r) => {
    const line = (out[r] ??= []);
    let c = 0;
    for (const cell of row.kids) {
      if (typeof cell === "string" || (cell.tag !== "td" && cell.tag !== "th")) continue;
      while (line[c]) c++;
      const down = Math.min(Number(attr(cell, "rowspan")) || 1, rows.length - r);
      const across = Math.min(Number(attr(cell, "colspan")) || 1, 50);
      for (let i = 0; i < down; i++) for (let j = 0; j < across; j++) (out[r + i] ??= [])[c + j] = cell;
      c += across;
    }
  });
  return out;
}
