import "dotenv/config";
import { db } from "@/server/db";
import { scoreEverything } from "@/server/fantasy/scoring";
import { setupFantasyGame } from "@/server/fantasy/setup";

/** npm run fantasy:setup -- [competition-slug …]   default: premier-league */
async function main() {
  const slugs = process.argv.slice(2);
  for (const slug of slugs.length ? slugs : ["premier-league"]) console.log(slug, (await setupFantasyGame(slug)) ?? "has no current season, skipped");
  console.log("scored", await scoreEverything());
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
