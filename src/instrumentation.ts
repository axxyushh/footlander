import * as Sentry from "@sentry/nextjs";

export async function register() {
  // Stops a misconfigured deployment at start-up instead of on the first request.
  const { env } = await import("@/lib/env");
  const { SENTRY_DSN, APP_ENV } = env();
  if (SENTRY_DSN) Sentry.init({ dsn: SENTRY_DSN, environment: APP_ENV, tracesSampleRate: 0.1, dataCollection: { userInfo: false, cookies: false } });
}

export const onRequestError = Sentry.captureRequestError;
