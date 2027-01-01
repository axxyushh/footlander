import { describe, expect, it } from "vitest";
import { renderMail, type FullTimeMailData } from "@/server/mail/templates";
import { readUnsubscribeToken, unsubscribeToken } from "@/server/mail/unsubscribe";

const match: FullTimeMailData = {
  competition: "Premier League", round: "matchday 19", home: { name: "Leeds United", short: "Leeds" }, away: { name: "Everton", short: "Everton" }, kickoffAt: "2027-01-01T20:00:00.000Z", href: "/matches/7", homeGoals: 2, awayGoals: 2,
  scorers: [{ side: "home", name: "A. One", minute: "10'" }, { side: "away", name: "B. Two", minute: "90+1'", kind: "pen" }],
};
const site = { siteUrl: "https://example.test", unsubscribeUrl: "https://example.test/unsubscribe?token=t" };

describe("match emails", () => {
  it("puts the scoreline in the subject and the scorers in both versions", () => {
    const m = renderMail("fulltime", match, site);
    expect(m.subject).toBe("Full-time: Leeds 2–2 Everton");
    for (const body of [m.html, m.text]) {
      expect(body).toContain("Honours even.");
      expect(body).toContain("https://example.test/matches/7");
      expect(body).toMatch(/B\. Two/);
    }
    expect(m.html).toContain("unsubscribe?token=t");
  });
  it("names the winner of a shoot-out", () => {
    const m = renderMail("fulltime", { ...match, homePens: 3, awayPens: 4 }, site);
    expect(m.subject).toContain("(3–4 on penalties)");
    expect(m.text).toContain("Everton win on penalties.");
  });
  it("does not claim a start nobody confirmed", () => {
    expect(renderMail("kickoff", { ...match, confirmed: false }, site).text).toContain("was due to kick off");
    expect(renderMail("kickoff", { ...match, confirmed: true }, site).text).toContain("has kicked off");
  });
  it("gives the time in the reader's zone, and survives a zone it does not know", () => {
    expect(renderMail("kickoff", match, { ...site, timeZone: "Asia/Kolkata" }).text).toContain("2 Jan, 01:30");
    expect(renderMail("kickoff", match, { ...site, timeZone: "Nowhere/Land" }).text).toContain("1 Jan, 20:00");
  });
  it("labels replays, escapes names and keeps line breaks out of the subject", () => {
    const m = renderMail("kickoff", { ...match, note: "Replay, not live", home: { name: "<img src=x onerror=1>", short: "Bad\r\nBcc: x@example.test" } }, site);
    expect(m.html).not.toContain("<img src=x");
    expect(m.subject).not.toMatch(/[\r\n]/);
    expect(m.subject).toContain("Replay, not live");
  });
});

describe("unsubscribe link", () => {
  it("accepts its own token and nothing else", () => {
    const token = unsubscribeToken("user_a");
    expect(readUnsubscribeToken(token)).toBe("user_a");
    expect(readUnsubscribeToken(token.replace("user_a", "user_b"))).toBeNull();
    expect(readUnsubscribeToken(`${token}x`)).toBeNull();
    expect(readUnsubscribeToken(undefined)).toBeNull();
  });
});
