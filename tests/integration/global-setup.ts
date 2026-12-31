import { execFileSync } from "node:child_process";

/** Applies the real migrations to the test database. Refuses any database not named for testing. */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://footlander:footlander@localhost:5432/footlander_test";
  if (!/_test(\?|$)/.test(url)) throw new Error("TEST_DATABASE_URL must point at a database whose name ends in _test. Its contents are erased.");
  process.env.DATABASE_URL = url;
  if (process.env.SKIP_MIGRATE !== "true") execFileSync("npx", ["prisma", "migrate", "deploy"], { env: { ...process.env, DATABASE_URL: url }, stdio: "inherit" });
}
