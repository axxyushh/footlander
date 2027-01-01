import "dotenv/config";
import { db } from "@/server/db";
import { buildHistory, scoreEverything } from "@/server/fantasy/scoring";
import { FANTASY_LEAGUES, setupFantasyGame } from "@/server/fantasy/setup";

/** npm run fantasy:setup -- [competition-slug …]   default: the five big leagues */
async function main() {
  const slugs = process.argv.slice(2).length ? process.argv.slice(2) : FANTASY_LEAGUES;
  for (const slug of slugs) console.log(slug, (await setupFantasyGame(slug)) ?? "has no current season, skipped");
  console.log("past seasons", await buildHistory(slugs));
  console.log("scored", await scoreEverything());
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
