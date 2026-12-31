import "dotenv/config";
import { bumpDataVersion } from "@/server/cache";
import { db } from "@/server/db";
import { scoreEverything } from "@/server/fantasy/scoring";
import { setupFantasyGame } from "@/server/fantasy/setup";
import { seedDemo } from "@/server/ingest/demo";
import { IngestStore } from "@/server/ingest/store";
import { redis } from "@/server/redis";

async function main() {
  await IngestStore.registerProviders();
  console.log(await seedDemo());
  console.log(await setupFantasyGame("demo-league"));
  console.log(await scoreEverything());
  await bumpDataVersion();
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
    redis()?.disconnect();
  });
