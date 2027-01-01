import "dotenv/config";
import { parseArgs } from "node:util";
import { env } from "@/lib/env";
import { bumpDataVersion } from "@/server/cache";
import { db } from "@/server/db";
import { IngestStore } from "@/server/ingest/store";
import { logger } from "@/server/logger";
import { assertLicensed, LicenceError, type ProviderKey } from "@/server/providers/registry";
import { redis } from "@/server/redis";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    since: { type: "string", default: "2023" },
    refresh: { type: "boolean", default: false },
    force: { type: "boolean", default: false },
    files: { type: "string" },
    only: { type: "string" },
  },
});

const JOBS: Record<string, () => Promise<unknown>> = {
  "11footy": async () =>
    (await import("@/server/ingest/elevenfooty")).ingestElevenfooty({
      detailSince: Number(values.since),
      refresh: values.refresh,
      force: values.force,
      files: values.files?.split(","),
    }),
  statsbomb: async () => (await import("@/server/ingest/statsbomb")).ingestStatsbomb(values.only?.split(","), values.force),
  fjelstul: async () => (await import("@/server/ingest/fjelstul")).ingestFjelstul(values.refresh),
  openfootball: async () => (await import("@/server/ingest/openfootball")).ingestOpenfootball(),
  thesportsdb: async () => (await import("@/server/ingest/badges")).ingestBadges(),
  careers: async () => (await import("@/server/ingest/careers")).ingestCareers(values.refresh),
  wikipedia: async () => (await import("@/server/ingest/clubs")).ingestClubs(values.refresh),
  wikimedia: async () => (await import("@/server/ingest/wikimedia")).ingestPhotos(),
};

/** Jobs not named after their source. */
const SOURCE: Record<string, ProviderKey> = { careers: "wikipedia" };

async function main() {
  const wanted = positionals.length === 0 || positionals[0] === "all" ? Object.keys(JOBS) : positionals;
  await IngestStore.registerProviders();
  let skipped = 0;
  for (const name of wanted) {
    const job = JOBS[name];
    if (!job) throw new Error(`Unknown source "${name}". Choose from: ${Object.keys(JOBS).join(", ")}, all.`);
    try {
      assertLicensed(SOURCE[name] ?? (name as ProviderKey), env());
    } catch (err) {
      if (!(err instanceof LicenceError) || positionals.includes(name)) throw err;
      logger.warn(`Skipping ${name}: ${err.message}`);
      skipped++;
      continue;
    }
    const started = Date.now();
    logger.info({ stats: await job(), seconds: Math.round((Date.now() - started) / 1000) }, `${name} finished`);
  }
  await db.$executeRaw`ANALYZE`;
  await bumpDataVersion();
  if (skipped) logger.warn("Some sources were skipped because of their licence. See DATA_SOURCES.md.");
}

main()
  .catch((err: unknown) => {
    logger.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
    redis()?.disconnect();
  });
