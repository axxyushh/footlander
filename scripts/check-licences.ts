import "dotenv/config";
import { env } from "@/lib/env";
import { db } from "@/server/db";
import { assertLicensed, PROVIDERS, type ProviderKey } from "@/server/providers/registry";

/** Fails a deployment whose database holds data its licence does not allow there. Run before every release. */
async function main() {
  const used = await db.externalMapping.groupBy({ by: ["providerKey"], _count: true });
  const problems = used.flatMap(({ providerKey, _count }) => {
    if (!(providerKey in PROVIDERS)) return [`${providerKey}: unknown provider with ${_count} records`];
    try {
      assertLicensed(providerKey as ProviderKey, env());
      return [];
    } catch (err) {
      return [`${(err as Error).message} (${_count} records loaded)`];
    }
  });
  const badges = await db.team.groupBy({ by: ["badgeSource"], where: { badgeSource: { not: null } }, _count: true });
  for (const { badgeSource, _count } of badges) {
    try {
      assertLicensed(badgeSource as ProviderKey, env());
    } catch (err) {
      problems.push(`${(err as Error).message} (${_count} club badges loaded)`);
    }
  }
  if (problems.length) throw new Error(`Licence check failed:\n  ${problems.join("\n  ")}`);
  console.log(`Licence check passed for APP_ENV=${env().APP_ENV}: ${used.map((u) => u.providerKey).join(", ") || "no data"}.`);
}

main()
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
