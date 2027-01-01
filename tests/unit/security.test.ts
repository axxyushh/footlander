import { clerkPhoto } from "@/server/auth/photo";
import { describe, expect, it } from "vitest";
import { assertSameOrigin } from "@/server/api/route";
import { createDevSession, readDevSession } from "@/server/auth/dev-session";
import { cleanText, spamReason } from "@/server/community/text";
import { contentSecurityPolicy } from "@/server/security-headers";

describe("development session", () => {
  it("round-trips", () => expect(readDevSession(createDevSession("ayush"))).toBe("ayush"));
  it("rejects a changed name, a bad signature and an old cookie", () => {
    const [, signature] = createDevSession("ayush").split(".");
    const forged = Buffer.from(JSON.stringify({ handle: "admin", exp: Date.now() + 1e6 })).toString("base64url");
    expect(readDevSession(`${forged}.${signature}`)).toBeNull();
    expect(readDevSession("abc.def")).toBeNull();
    expect(readDevSession(createDevSession("ayush", Date.now() - 8 * 86_400_000))).toBeNull();
    expect(readDevSession(undefined)).toBeNull();
  });
});

describe("cross-site requests", () => {
  const req = (origin?: string) => new Request("http://localhost:3000/api", { method: "POST", headers: { host: "localhost:3000", ...(origin ? { origin } : {}) } });
  it("allows our own origin", () => expect(() => assertSameOrigin(req("http://localhost:3000"))).not.toThrow());
  it.each([["https://evil.example"], ["null"], [undefined]])("refuses %s", (o) => expect(() => assertSameOrigin(req(o))).toThrow(/Cross-site/));
});

describe("community text", () => {
  it("strips invisible and direction-changing characters", () => expect(cleanText("  hi\u202Ethere\u200B\n\n\n\nyou ")).toBe("hithere\n\nyou"));
  it("spots spam", () => {
    const now = new Date();
    expect(spamReason("http://a.co http://b.co http://c.co", [])).toMatch(/links/);
    expect(spamReason("Same words as before", [{ body: "same WORDS as before!", createdAt: now }])).toMatch(/already/);
    expect(spamReason("goooooooooooooooooooal", [])).toMatch(/repeated/);
    expect(spamReason("What a goal by Marta", [])).toBeNull();
  });
});

it("only runs scripts that carry the nonce", () => {
  const csp = contentSecurityPolicy("abc", false);
  expect(csp).toContain("'nonce-abc'");
  expect(csp).not.toMatch(/script-src[^;]*unsafe-(inline|eval)/);
});

describe("profile pictures", () => {
  it("takes only a real picture, and only from Clerk", () => {
    expect(clerkPhoto({ hasImage: true, imageUrl: "https://img.clerk.com/abc" })).toBe("https://img.clerk.com/abc");
    expect(clerkPhoto({ hasImage: false, imageUrl: "https://img.clerk.com/stand-in" })).toBeNull();
    expect(clerkPhoto({ hasImage: true, imageUrl: "https://evil.test/img.clerk.com/" })).toBeNull();
    expect(clerkPhoto(null)).toBeNull();
  });
});
