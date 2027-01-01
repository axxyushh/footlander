import { PrismaPg } from "@prisma/adapter-pg";
import { $Enums, Prisma, PrismaClient } from "@/generated/prisma/client";
import { env } from "@/lib/env";

const store = globalThis as unknown as { __footlanderDatabase?: { key: string; client: PrismaClient } };

/** Every table, column and enum this build of the client knows. */
const SHAPE = JSON.stringify([$Enums, Object.entries(Prisma).filter(([name]) => name.endsWith("ScalarFieldEnum"))]);

function client(): PrismaClient {
  const { DATABASE_URL, DATABASE_POOL_SIZE } = env();
  // `next dev` reloads .env while running, so a changed address needs a new connection.
  const url = (process.env.NODE_ENV === "development" && process.env.DATABASE_URL) || DATABASE_URL;
  // A database update also replaces the generated client, and the one kept from before would not know the new columns.
  const key = url + SHAPE;
  if (store.__footlanderDatabase?.key !== key) {
    void store.__footlanderDatabase?.client.$disconnect().catch(() => undefined);
    // The driver already checks certificates in all these modes, and warns unless the strict name is used.
    // A hosted database that has gone to sleep needs a few seconds to wake.
    const adapter = new PrismaPg({ connectionString: url.replace(/([?&]sslmode=)(?:require|prefer|verify-ca)(?=&|$)/, "$1verify-full"), max: DATABASE_POOL_SIZE, connectionTimeoutMillis: 10_000 });
    store.__footlanderDatabase = { key, client: new PrismaClient({ adapter }) };
  }
  return store.__footlanderDatabase!.client;
}

/** Created on first use, so importing a module never needs a database (e.g. during `next build`). */
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, key) {
    const current = client();
    const value = Reflect.get(current, key);
    return typeof value === "function" ? value.bind(current) : value;
  },
});

export * from "@/generated/prisma/client";
