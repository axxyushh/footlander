import "dotenv/config";
import { audit } from "@/server/audit";
import { db } from "@/server/db";

/** npm run admin:grant -- <handle> [USER|MODERATOR|ADMIN] */
async function main() {
  const [handle, role = "ADMIN"] = process.argv.slice(2);
  if (!handle || !["USER", "MODERATOR", "ADMIN"].includes(role)) throw new Error("Usage: npm run admin:grant -- <handle> [USER|MODERATOR|ADMIN]");
  const user = await db.user.update({ where: { handle }, data: { role: role as "USER" | "MODERATOR" | "ADMIN" } });
  await audit(null, "user.role", user.id, { role });
  console.log(`@${handle} is now ${role}.`);
}

main()
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
