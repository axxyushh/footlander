import { describe, expect, it } from "vitest";
import { isThem, listed, titlesFor, totals, type Subject } from "@/server/ingest/careers";
import { impossibleYears } from "@/server/ingest/namesakes";
import { dayIn, plainText, readCareer } from "@/server/ingest/wikitext";

const ARTICLE = `{{Short description|Footballer}}
{{Infobox football biography
| name = A. Player
| birth_date = {{birth date and age|1985|2|5|df=y}}<ref name="x">{{cite web |url=https://a.test/?a=b|title=T}}</ref>
| current_club = [[Al-Nassr FC|Al-Nassr]]
| years1 = 2002–2003 | clubs1 = [[Sporting CP]] | caps1 = 25 | goals1 = 3
| years2 = 2003 | clubs2 = → [[FC Loan|Loan Town]] (loan) | caps2 = 5<!-- league --> | goals2 = 1
| years3 = 2004– | clubs3 = [[Al-Nassr FC|Al-Nassr]] | caps3 = 1,070 | goals3 = 600{{efn|note}}
| national_team1 = [[Portugal national under-21 football team|Portugal U21]] | national_caps1 = 10 | national_goals1 = 3
| national_team2 = [[Portugal national football team|Portugal]]
| national_caps2 = [[List of men's footballers with 100 or more international caps#X|231]]
| national_goals2 = [[List of goals|146]]
| club_update = 19:00, 16 December 2026 (UTC)
}}
His career total of goals grew.
{| class="wikitable"
|-
!colspan="3"|Career total
!1,100!!604!!78!!44!!colspan="2"|—!!22!!12!!1,200!!660
|}
===International===
{|
! colspan="2" |Career total
! 167
! 84
! 64
! 62
! 231
! 146
|}`;
const them: Subject = { id: 1, fullName: "A Player", shortName: "A. Player", birthDate: "1985-02-05", wikipediaUrl: null, club: null, apps: 884, goals: 671, first: 2002, year: 2026 };

describe("a player's whole career", () => {
  const c = readCareer(ARTICLE)!;
  it("reads the facts box: birth date, present club, spells and the senior team alone", () => {
    expect(c).toMatchObject({ birthDate: "1985-02-05", club: { name: "Al-Nassr", page: "Al-Nassr FC" }, national: { apps: 231, goals: 146 }, asOf: "2026-12-16" });
    expect(c.spells).toEqual([
      { club: "Sporting CP", page: "Sporting CP", years: "2002–2003", apps: 25, goals: 3, loan: false },
      { club: "Loan Town", page: "FC Loan", years: "2003", apps: 5, goals: 1, loan: true },
      { club: "Al-Nassr", page: "Al-Nassr FC", years: "2004–", apps: 1070, goals: 600, loan: false },
    ]);
  });
  it("takes the club total only when its parts add up, and never one club or the international one", () => {
    expect(c.clubTotal).toEqual({ apps: 1200, goals: 660 });
    expect(readCareer(ARTICLE.replace("1,200!!660", "1,201!!660"))!.clubTotal).toEqual({ apps: 1201, goals: 660 });
    expect(readCareer(ARTICLE.replace("1,200!!660", "1,260!!660"))!.clubTotal).toBeNull();
    expect(readCareer(ARTICLE.replace("caps3 = 1,070", "caps3 = 400"))!.clubTotal).toBeNull();
    const club = '|-\n!colspan="2"|Total\n!1,095!!603!!50!!30!!1,145!!633\n|-\n!colspan="3"|Career total';
    expect(readCareer(ARTICLE.replace('|-\n!colspan="3"|Career total', club))!.clubTotal).toEqual({ apps: 1200, goals: 660 });
  });
  it("adds club and country, unless our own count is already higher", () => {
    expect(totals(them, c)).toEqual({ clubApps: 1200, clubGoals: 660, apps: 1431, goals: 806 });
    expect(totals({ apps: 1500, goals: 10 }, c).apps).toBeNull();
  });
  it("needs the birth date, or the present club when we have no date", () => {
    expect(isThem(them, c)).toBe(true);
    expect(isThem({ ...them, birthDate: "1985-02-06" }, c)).toBe(false);
    expect(isThem({ ...them, birthDate: "1985-02-06", club: { name: "Al-Nassr", page: null } }, c)).toBe(true);
    expect(isThem({ ...them, birthDate: "1984-02-06", club: { name: "Al-Nassr", page: null } }, c)).toBe(false);
    expect(isThem({ ...them, birthDate: null }, c)).toBe(false);
    expect(isThem({ ...them, birthDate: null, club: { name: "Nassr", page: "Al-Nassr FC" } }, c)).toBe(true);
  });
  it("gives managers and the retired no club", () => {
    expect(readCareer(ARTICLE.replace("[[Al-Nassr FC|Al-Nassr]]\n| years1", "[[Gulf United FC|Gulf United]] (manager)\n| years1"))!.club).toBeNull();
    expect(readCareer(ARTICLE.replace("current_club = [[Al-Nassr FC|Al-Nassr]]", "current_club ="))!.club).toBeNull();
    expect(readCareer("An article about a town.")).toBeNull();
  });
  it("tries the known article first, then names with a footballer's suffix", () => {
    expect(titlesFor({ ...them, fullName: "Rodri", wikipediaUrl: "https://en.wikipedia.org/wiki/Rodri_(footballer,_born_1996)" })[0]).toBe("Rodri (footballer, born 1996)");
    expect(titlesFor({ ...them, fullName: "Tomás Soucek", shortName: "Tomás Soucek" })).toContain("Tomas Soucek");
    expect(titlesFor(them)).toEqual(["A Player", "A Player (footballer)", "A Player (footballer, born 1985)"]);
  });
  it("finds a dateless player's candidates on a disambiguation page, and rules out the wrong age", () => {
    const page = "'''Rodri''' may refer to:\n* [[Rodri (footballer, born 1996)]], Spanish footballer\n* [[Rodri (singer)]], singer\n{{hndis|Rodri}}";
    expect(listed(page)).toEqual(["Rodri (footballer, born 1996)"]);
    expect(listed("* [[Someone]], footballer")).toEqual([]);
    expect(isThem({ ...them, birthDate: null, first: 1970, club: { name: "Nassr", page: "Al-Nassr FC" } }, c)).toBe(false);
  });
  it("cleans markup and dates", () => {
    expect(plainText("{{nowrap|[[A B|B]]}}<ref>x</ref> '''c'''&nbsp;{{efn|d}}")).toBe("B c");
    expect(dayIn("May 3, 2026")).toBe("2026-05-03");
    expect(dayIn("")).toBeNull();
  });
});

describe("namesakes joined into one record", () => {
  it("rules out seasons by age", () => {
    expect(impossibleYears("1934-03-08", false, [2015, 2026])).toEqual([2015, 2026]);
    expect(impossibleYears("1994-10-03", true, [2004, 2008, 2009, 2025])).toEqual([2004, 2008]);
    expect(impossibleYears("1985-02-05", false, [2002, 2026])).toEqual([]);
    expect(impossibleYears("1978-01-28", true, [1997, 2020, 2023])).toEqual([]);
  });
  it("gives a late spell to the later player from its first season", () => {
    expect(impossibleYears("1976-04-04", false, [1998, 2006, 2016, 2018, 2019, 2026])).toEqual([2016, 2018, 2019, 2026]);
  });
});
