import { describe, expect, it } from "vitest";
import { detailsFrom, inCountry, rankArticles, settle, storyFrom, type Club } from "@/server/ingest/clubs";
import { winnersFrom, years } from "@/server/ingest/honours";
import { grid, parseHtml, findAll, text } from "@/server/ingest/html";

const club = (o: Partial<Club> = {}): Club => ({ id: 1, name: "Nice", shortName: "Nice", country: "France", foundedYear: 1904, ...o });
const a = (title: string, label = title) => `<a href="/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}">${label}</a>`;
const table = (head: string[], rows: string[][]) => `<table class="wikitable sortable"><tbody><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;

describe("reading Wikipedia's tables", () => {
  it("leaves out footnotes, hidden keys and struck-out values, and repeats spanning cells", () => {
    const t = findAll(parseHtml('<table><tr><td rowspan="2">A<sup>[1]</sup></td><td><span style="display:none">x</span>1 &amp; 2</td></tr><tr><td><s>1999</s> 2000<br>b</td></tr></table>'), (n) => n.tag === "table")[0]!;
    expect(grid(t).map((r) => r.map(text))).toEqual([["A", "1 & 2"], ["A", "2000\nb"]]);
  });
  it("counts a season for the year it ended", () => {
    expect(years("1999–2000, 2003–04, 1899-1900, 1971, 1998/99")).toEqual([{ year: 2000, label: "1999–2000" }, { year: 2004, label: "2003–04" }, { year: 1900, label: "1899–1900" }, { year: 1971, label: null }, { year: 1999, label: "1998–99" }]);
    expect(years("1899–00")[0]!.year).toBe(1900);
  });
});

describe("titles", () => {
  it("keeps a club only when its years add up to its wins", () => {
    const r = winnersFrom(table(["Club", "Winners", "Runners-up", "Winning years"], [[a("Juventus FC", "Juventus"), "2", "1", "2002–03, <s>2004–05</s>, 2011–12"], [a("Torino FC"), "3", "0", "1943, 1946"], ["Total", "5", "", ""]]));
    expect(r.winners).toEqual([{ page: "Juventus FC", name: "Juventus", years: [{ year: 2003, label: "2002–03" }, { year: 2012, label: "2011–12" }] }]);
    expect(r.rejected).toEqual(["Torino FC: 3 wins, 2 years"]);
  });
  it("adds up a list of finals, and checks it against the page's totals", () => {
    const finals = table(["Season", "Winners", "Score"], [["1871–72", `${a("Wanderers F.C.", "Wanderers")} (1)`, "1–0"], ["1872–73", `${a("Wanderers F.C.", "Wanderers")} (2)`, "2–0"], ["1872–73", `${a("Wanderers F.C.", "Wanderers")} (2)`, "replay"], ["1874", `${a("Oxford")} (1)`, "2–0"]]);
    const totals = table(["Club", "Wins", "First final won"], [[a("Wanderers F.C."), "2", "1872"], [a("Oxford"), "2", "1874"]]);
    const r = winnersFrom(finals + totals);
    expect(r.winners.map((w) => [w.name, w.years.length])).toEqual([["Wanderers", 2]]);
    expect(r.rejected).toHaveLength(1);
  });
  it("joins lists split by era, shared titles and a club's former name", () => {
    const season = (rows: [string, string][]) => table(["Season", "Champions", "Runners-up"], rows.map(([x, w]) => [x, w, "X"]));
    const html = season([["1890–91", `${a("Dumbarton F.C.", "Dumbarton")} (1) and ${a("Rangers F.C.", "Rangers")} (1)`], ["1891–92", `${a("Dumbarton F.C.", "Dumbarton")} (2)`], ["1892–93", `${a("Aviación")} (1)`]])
      + season([["1898–99", `${a("Rangers F.C.", "Rangers")} (2)`], ["1899–1900", `${a("Atlético Madrid")} (2)`]])
      + table(["Club", "Champions", "Last"], [[a("Rangers F.C."), "2", ""], [a("Dumbarton F.C."), "2", ""], [a("Atlético Madrid"), "2", ""]]);
    expect(winnersFrom(html).winners.map((w) => [w.page, w.years.length])).toEqual([["Dumbarton F.C.", 2], ["Rangers F.C.", 2]]);
    expect(winnersFrom(html, (p) => (p === "Aviación" ? "Atlético Madrid" : p)).winners.map((w) => w.page)).toContain("Atlético Madrid");
  });
  it("says nothing when a page has no list it can read", () => expect(winnersFrom("<p>Moved</p>").winners).toEqual([]));
});

describe("matching a club to its article", () => {
  const chooseArticle = (c: Club, f: Parameters<typeof rankArticles>[1]) => rankArticles(c, f)[0] ?? null;
  const found = (title: string, description: string, index = 1, redirects?: string[]) => ({ title, description, index, redirects: redirects?.map((t) => ({ title: t })) });
  it("takes the club, never its women's team, season or stadium", () => {
    expect(chooseArticle(club(), [found("OGC Nice (women)", "French football club", 1), found("2025–26 OGC Nice season", "OGC Nice season", 2), found("OGC Nice", "Association football club in France", 3)])).toMatchObject({ title: "OGC Nice", needsYear: false });
    expect(chooseArticle(club({ name: "Arsenal", country: "England" }), [found("Arsenal W.F.C.", "Women's football club in London, England")])).toBeNull();
  });
  it("prefers the club in the right country, and wants the founding year when unsure", () => {
    const two = [found("Arsenal de Sarandí", "Football club in Argentina", 1), found("Arsenal F.C.", "Association football club in London, England", 2)];
    expect(chooseArticle(club({ name: "Arsenal", country: "England" }), two)!.title).toBe("Arsenal F.C.");
    expect(chooseArticle(club({ name: "Sabah FK", country: "Azerbaijan" }), [found("Sabah F.C.", "Football club in Malaysia")])).toMatchObject({ needsYear: true });
  });
  it("knows a club by its other names", () => {
    const c = club({ name: "Athletic Club", country: "Spain" });
    expect(chooseArticle(c, [found("Athletic Bilbao", "Spanish football club", 1, ["Athletic Club"])])).toMatchObject({ title: "Athletic Bilbao", how: "exact" });
  });
  it("takes the football team over the sports club it belongs to", () => {
    const two = [found("Galatasaray S.K.", "Turkish professional sports club", 1), found("Galatasaray S.K. (football)", "Turkish professional football club", 2)];
    expect(chooseArticle(club({ name: "Galatasaray", country: "Türkiye" }), two)!.title).toBe("Galatasaray S.K. (football)");
  });
  it("lets the founding year settle between clubs with the same name", () => {
    const fc = { title: "FC Lyon", how: "core" as const, needsYear: false, year: 1893 };
    const ol = { title: "Olympique Lyonnais", how: "contained" as const, needsYear: true, year: 1950 };
    expect(settle([fc, ol], 1950)).toBe(ol);
    expect(settle([fc, ol], null)).toBe(fc);
    expect(settle([ol], 1899)).toBeNull();
    expect(chooseArticle(club({ name: "Napoli", country: "Italy" }), [found("Napoli Women", "Italian football club", 1), found("SSC Napoli", "Association football club in Italy", 2)])!.title).toBe("SSC Napoli");
  });
  it("reads countries and their adjectives", () => {
    expect(inCountry("German association football club", "Germany")).toBe(true);
    expect(inCountry("Association football club in Amsterdam, Netherlands", "Netherlands")).toBe(true);
    expect(inCountry("Association football club in Monaco", "France")).toBe(true);
    expect(inCountry("Football club in Malaysia", "Azerbaijan")).toBe(false);
  });
});

describe("a club's story", () => {
  it("takes the opening and the History section, with its headings", () => {
    const s = storyFrom("Club ( ; ) is a club.\nSecond.\n\n== History ==\n\n=== Early years ===\nBegan.\n\n=== Empty ===\n\n=== Later ===\nWent on.\n\n== Stadium ==\nGround.");
    expect(s).toEqual({ about: "Club is a club.\n\nSecond.", history: "## Early years\n\nBegan.\n\n## Later\n\nWent on." });
    expect(storyFrom("Only this.")).toEqual({ about: "Only this.", history: null });
  });
  it("stops a long history at the end of a paragraph", () => {
    const h = storyFrom(`A.\n== History ==\n${Array.from({ length: 20 }, () => "x".repeat(900)).join("\n")}\n=== Next ===`).history!;
    expect(h.length).toBeLessThan(4_100);
    expect(h.endsWith("x")).toBe(true);
  });
  it("reads the facts box", () => {
    const row = (k: string, v: string) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`;
    expect(detailsFrom(`<table class="infobox vcard"><tbody>${row("Nicknames", "<i>The Gunners</i><br>Gooners (supporters)<sup>[2]</sup>")}${row("Founded", "4 October 1886<span>; 140 years ago</span><span style=\"display:none\"> (1886-10-04)</span> as Dial Square")}${row("Capacity", "60,704<sup>[3]</sup>")}${row("Co-chairmen", "<ul><li>A</li><li>B</li></ul>")}${row("Website", '<a href="https://www.arsenal.com/">arsenal.com</a>')}</tbody></table>`)).toEqual({
      nickname: "The Gunners, Gooners (supporters)", founded: "4 October 1886 as Dial Square", capacity: "60,704", president: "A, B", website: "https://www.arsenal.com/",
    });
  });
});
