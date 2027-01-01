import { describe, expect, it } from "vitest";
import { fdMatch, fdScore, fdStatus, findFixture, matchTeam } from "@/server/providers/football-data";
import { badgesFrom } from "@/server/ingest/badges";
import { assertLicensed } from "@/server/providers/registry";
import { freeLicence, matchPhotos, parseRows, photoFrom } from "@/server/ingest/wikimedia";

const teams = [
  { id: 1, name: "Manchester United", shortName: "Manchester United" }, { id: 2, name: "Manchester City", shortName: "Manchester City" }, { id: 3, name: "Bayern Munich", shortName: "Bayern Munich" }, { id: 4, name: "Brighton & Hove Albion", shortName: "Brighton" },
];
const team = (id: number, name: string, shortName?: string) => ({ id, name, shortName });
const raw = { id: 9, utcDate: "2027-01-02T12:30:00Z", status: "TIMED", homeTeam: team(66, "Manchester United FC", "Man United"), awayTeam: team(397, "Brighton & Hove Albion FC", "Brighton Hove"), score: { duration: "REGULAR", fullTime: { home: null, away: null } } };
const stored = (o: object) => ({ id: 50, homeTeamId: 1, awayTeamId: 4, kickoffAt: new Date("2027-01-02T12:30:00Z"), status: "SCHEDULED" as const, homeGoals: null, awayGoals: null, eventsSource: null, statsSource: null, ...o });

describe("football-data.org", () => {
  it("finds clubs already in the league and refuses to guess", () => {
    expect(matchTeam(raw.homeTeam, teams)).toBe(1);
    expect(matchTeam(raw.awayTeam, teams)).toBe(4);
    expect(matchTeam(team(1, "Leeds United FC"), teams)).toBeNull();
  });
  it("finds the match by club and day, even when one name is not recognised", () => {
    const m = fdMatch.parse(raw);
    expect(findFixture(m, teams, [stored({}), stored({ id: 51, homeTeamId: 4, awayTeamId: 1, kickoffAt: new Date("2026-09-01T12:00:00Z") })])?.id).toBe(50);
    expect(findFixture({ ...m, homeTeam: team(5, "FC Bayern München") }, teams, [stored({ homeTeamId: 3 })])?.id).toBe(50);
    expect(findFixture({ ...m, homeTeam: team(5, "Nobody"), awayTeam: team(6, "No one") }, teams, [stored({})])).toBeNull();
  });
  it("finds a match that was moved to another month", () => {
    expect(findFixture(fdMatch.parse(raw), teams, [stored({ kickoffAt: new Date("2026-11-20T12:00:00Z") })])?.id).toBe(50);
  });
  it("takes penalties out of the running score", () => {
    expect(fdScore({ duration: "PENALTY_SHOOTOUT", fullTime: { home: 5, away: 6 }, regularTime: { home: 1, away: 1 }, extraTime: { home: 0, away: 0 }, penalties: { home: 4, away: 5 } })).toEqual({ home: 1, away: 1, homePens: 4, awayPens: 5 });
    expect(fdScore({ duration: "REGULAR", fullTime: { home: 2, away: 0 } })).toEqual({ home: 2, away: 0, homePens: null, awayPens: null });
  });
  it("maps statuses", () => expect(["TIMED", "IN_PLAY", "PAUSED", "FINISHED", "POSTPONED"].map(fdStatus)).toEqual(["SCHEDULED", "LIVE", "HALF_TIME", "FINISHED", "POSTPONED"]));
});

describe("Wikimedia photos", () => {
  const player = (id: number, name: string, birthDate: string) => ({ id, names: [name], birthDate, gender: "MEN" as const, nationality: null });
  const row = (name: string, birthDate: string) => ({ file: `${name}.jpg`, name, birthDate, gender: "MEN" as const });
  it("needs the same birth date and a matching name", () => {
    const found = matchPhotos([row("Harry Kane", "1993-07-28"), row("Someone Else", "1993-07-28"), row("Harry Kane", "1980-01-01")], [player(1, "Harry Edward Kane", "1993-07-28"), player(2, "Jon Other", "1993-07-28")]);
    expect([...found]).toEqual([[1, "Harry Kane.jpg"]]);
  });
  it("leaves out anyone under 18", () => {
    const now = new Date("2027-01-01T00:00:00Z");
    const rows = [row("Young One", "2009-01-02"), row("Just Adult", "2009-01-01")];
    expect([...matchPhotos(rows, [player(1, "Young One", "2009-01-02"), player(2, "Just Adult", "2009-01-01")], now).keys()]).toEqual([2]);
  });
  it("accepts free licences only", () => {
    for (const ok of ["CC BY-SA 4.0", "CC BY 2.0", "CC0", "Public domain"]) expect(freeLicence(ok)).toBe(true);
    for (const no of ["CC BY-NC 2.0", "CC BY-ND 4.0", "CC BY-NC-SA 3.0", "Fair use", ""]) expect(freeLicence(no)).toBe(false);
  });
  it("keeps the author and source, without their markup", () => {
    const page = (licence: string, url = "https://upload.wikimedia.org/x/330px-a.jpg") => ({ title: "File:a.jpg", imageinfo: [{ thumburl: url, descriptionurl: "https://commons.wikimedia.org/wiki/File:a.jpg", extmetadata: { Artist: { value: '<a href="//x">Jo &amp; Co</a>' }, LicenseShortName: { value: licence } } }] });
    expect(photoFrom(page("CC BY-SA 4.0"))).toMatchObject({ photoCredit: "Jo & Co", photoLicence: "CC BY-SA 4.0" });
    // Wikimedia serves resized photos from a second host.
    expect(photoFrom(page("CC BY 4.0", "https://thumb.wikimedia.org/x/330px-a.jpg"))?.photoUrl).toContain("thumb.wikimedia.org");
    expect(photoFrom(page("CC BY 4.0", "https://thumb.wikimedia.org.evil.test/a.jpg"))).toBeNull();
    expect(photoFrom(page("CC BY-NC 4.0"))).toBeNull();
    expect(photoFrom(page("CC BY 4.0", "https://elsewhere.test/a.jpg"))).toBeNull();
  });
  it("reads the query result", () => {
    const rows = parseRows({ results: { bindings: [{ img: { value: "http://commons.wikimedia.org/wiki/Special:FilePath/Harry%20Kane.jpg" }, dob: { value: "1993-07-28T00:00:00Z" }, name: { value: "Harry Kane" }, sex: { value: "http://www.wikidata.org/entity/Q6581097" } }, { dob: { value: "x" } }] } });
    expect(rows).toEqual([{ file: "Harry Kane.jpg", name: "Harry Kane", birthDate: "1993-07-28", gender: "MEN" }]);
  });
});

describe("club badges", () => {
  const art = (n: string) => `https://r2.thesportsdb.com/images/media/team/badge/${n}.png`;
  const event = (o: object) => ({ idEvent: "1", dateEvent: "2027-01-02", strTimestamp: "2027-01-02T12:30:00", strHomeTeam: "Manchester United", strAwayTeam: "Seagulls", strHomeTeamBadge: art("mu"), strAwayTeamBadge: art("bha"), ...o });
  it("gives both clubs of a match we hold their badge, even when one name differs", () => {
    expect([...badgesFrom([event({})], teams, [stored({})])]).toEqual([[1, art("mu")], [4, art("bha")]]);
  });
  it("takes nothing from a match we do not hold, or a picture from elsewhere", () => {
    expect(badgesFrom([event({ strHomeTeam: "Nobody", strAwayTeam: "No one" })], teams, [stored({})]).size).toBe(0);
    expect([...badgesFrom([event({ strHomeTeamBadge: "https://evil.test/x.png" })], teams, [stored({})]).keys()]).toEqual([4]);
    expect(badgesFrom([event({ strTimestamp: null, dateEvent: null })], teams, [stored({})]).size).toBe(0);
  });
  it("is refused in production", () => {
    expect(() => assertLicensed("thesportsdb", { APP_ENV: "production", ALLOW_NONCOMMERCIAL_DATA: true })).toThrow(/development only/);
    expect(() => assertLicensed("thesportsdb", { APP_ENV: "development", ALLOW_NONCOMMERCIAL_DATA: false })).not.toThrow();
  });
});
