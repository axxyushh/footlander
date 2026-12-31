import "dotenv/config";
import { parseArgs } from "node:util";
import { db } from "@/server/db";
import { queueReplay } from "@/server/live/queue";

/** npm run replay -- [fixtureId] [--speed 15]  (match minutes per real minute; default 15) */
const { positionals, values } = parseArgs({ allowPositionals: true, options: { speed: { type: "string", default: "15" } } });

async function main() {
  const source =
    Number(positionals[0]) ||
    (await db.fixture.findFirst({ where: { status: "FINISHED", isReplay: false, hasActions: true, competition: { slug: "world-cup" }, stage: { contains: "inal", mode: "insensitive" }, homePens: { not: null } }, orderBy: { kickoffAt: "desc" } }))?.id ||
    (await db.fixture.findFirst({ where: { status: "FINISHED", isReplay: false, events: { some: {} } }, orderBy: { kickoffAt: "desc" } }))?.id;
  if (!source) throw new Error("No finished match with events to replay. Run an ingest first.");
  const id = await queueReplay(source, { tickMs: Math.max(200, Math.round(60_000 / Number(values.speed))) });
  console.log(`Replay queued. With the worker running, open /matches/${id}`);
}

main()
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
