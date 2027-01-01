import { z } from "zod";

const flag = z
  .enum(["true", "false", ""])
  .optional()
  .transform((v) => v === "true");
const optional = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined));

const schema = z
  .object({
    /** Deployment stage. Separate from NODE_ENV, which is "production" for any built app. */
    APP_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required. Copy .env.example to .env."),
    DATABASE_POOL_SIZE: z.coerce.number().int().min(1).max(100).default(10),
    REDIS_URL: optional,
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error", "silent"]).default("info"),
    NEXT_PUBLIC_SITE_URL: z.string().default("http://localhost:3000"),
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: optional,
    CLERK_SECRET_KEY: optional,
    AUTH_DEV_MODE: flag,
    AUTH_DEV_SECRET: optional,
    ALLOW_NONCOMMERCIAL_DATA: flag,
    API_FOOTBALL_KEY: optional,
    API_FOOTBALL_LEAGUES: z.string().default("39,140,78,135,61,2"),
    API_FOOTBALL_SEASON: z.coerce.number().int().optional(),
    API_FOOTBALL_DAILY_LIMIT: z.coerce.number().int().default(100),
    /** football-data.org token. Used for scores when API_FOOTBALL_KEY is not set. */
    FOOTBALL_DATA_KEY: optional,
    /** smtp://user:password@host:587 or smtps://…:465 */
    SMTP_URL: optional,
    EMAIL_FROM: optional,
    SENTRY_DSN: optional,
  })
  .superRefine((env, ctx) => {
    if (env.APP_ENV === "production" && env.AUTH_DEV_MODE) {
      ctx.addIssue({ code: "custom", path: ["AUTH_DEV_MODE"], message: "AUTH_DEV_MODE must be off when APP_ENV=production." });
    }
    if (Boolean(env.CLERK_SECRET_KEY) !== Boolean(env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY)) {
      ctx.addIssue({ code: "custom", path: ["CLERK_SECRET_KEY"], message: "Set both Clerk keys or neither." });
    }
  });

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join("\n")}`);
  }
  return result.data;
}

export function env(): Env {
  return (cached ??= parseEnv(process.env));
}

export type AuthMode = "clerk" | "dev" | "off";

export function authMode(e: Pick<Env, "CLERK_SECRET_KEY" | "AUTH_DEV_MODE" | "APP_ENV"> = env()): AuthMode {
  if (e.CLERK_SECRET_KEY) return "clerk";
  return e.AUTH_DEV_MODE && e.APP_ENV !== "production" ? "dev" : "off";
}
