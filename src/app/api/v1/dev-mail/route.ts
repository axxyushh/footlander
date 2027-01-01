import { env } from "@/lib/env";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { renderMail } from "@/server/mail/templates";

/** Shows what each email looks like, under `next dev` only: /api/v1/dev-mail?template=fulltime */
export async function GET(request: Request) {
  if (process.env.NODE_ENV !== "development") return new Response("Not found", { status: 404 });
  const which = new URL(request.url).searchParams.get("template") ?? "kickoff";
  const logo = `data:image/png;base64,${(await readFile(path.join(/* turbopackIgnore: true */ process.cwd(), "public", "brand", "email-logo.png"))).toString("base64")}`;
  const context = { siteUrl: env().NEXT_PUBLIC_SITE_URL, unsubscribeUrl: "#", timeZone: "Asia/Kolkata", logo };
  const match = { competition: "Example League", round: "matchday 19", home: { name: "Example Rovers", short: "Rovers", colour: "2f9e5c" }, away: { name: "Sample Athletic", short: "Athletic", colour: "73b9ea" }, venue: "Example Park", kickoffAt: new Date().toISOString(), href: "/live", note: "Preview" };
  const mail = which === "welcome" ? renderMail("welcome", { name: "Ayush" }, { ...context, unsubscribeUrl: null })
    : which === "fulltime" ? renderMail("fulltime", { ...match, homeGoals: 2, awayGoals: 1, scorers: [{ side: "home", name: "A. Player", minute: "23'" }, { side: "away", name: "B. Forward", minute: "51'", kind: "pen" }, { side: "home", name: "C. Winger", minute: "90+2'" }] }, context)
    : renderMail("kickoff", match, context);
  return new Response(mail.html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
