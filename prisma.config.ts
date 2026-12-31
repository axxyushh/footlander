import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // `prisma generate` runs on install, before a database exists, so no hard failure here.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
