import { afterAll, vi } from "vitest";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://footlander:footlander@localhost:5432/footlander_test";
process.env.APP_ENV = "test";
process.env.AUTH_DEV_MODE = "true";
process.env.LOG_LEVEL = "silent";
process.env.REDIS_URL = "";
process.env.SMTP_URL = "smtp://127.0.0.1:2599";
process.env.EMAIL_FROM = "hello@example.test";
process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
process.env.CLERK_SECRET_KEY = "";
process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = "";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));
// React's request cache would hold the first viewer for the whole test run.
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

declare global {
  var signIn: (handle: string | null) => Promise<void>;
}
globalThis.signIn = async (handle) => {
  const { createDevSession, DEV_COOKIE } = await import("@/server/auth/dev-session");
  if (handle) jar.set(DEV_COOKIE, createDevSession(handle));
  else jar.delete(DEV_COOKIE);
};

afterAll(async () => {
  const { db } = await import("@/server/db");
  await db.$disconnect();
});
