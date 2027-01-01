import { randomUUID } from "node:crypto";
import * as Sentry from "@sentry/nextjs";
import { z } from "zod";
import { authMode, env } from "@/lib/env";
import type { Role, User } from "@/generated/prisma/client";
import { getViewer } from "../auth/viewer";
import { logger } from "../logger";
import { hit, type RateLimit } from "../rate-limit";
import { ApiError, badRequest, forbidden, unauthorized } from "./errors";

type Schema = z.ZodType;
type Out<S> = S extends Schema ? z.output<S> : undefined;

interface Config<P, Q, B, A> {
  params?: P;
  query?: Q;
  body?: B;
  /** "user" needs a signed-in viewer. A role needs that role or a higher one. */
  auth?: A;
  /** Visitors without an account may call this too. Everything else needs one. */
  open?: boolean;
  limit?: RateLimit;
  /** Seconds a CDN may keep a public response. */
  cdnSeconds?: number;
}

interface Context<P, Q, B, A> {
  params: Out<P>;
  query: Out<Q>;
  body: Out<B>;
  viewer: A extends "user" | Role ? User : User | null;
  request: Request;
}

export interface Payload {
  data: unknown;
  meta?: Record<string, unknown>;
  status?: number;
}

const RANK: Record<Role, number> = { USER: 0, MODERATOR: 1, ADMIN: 2 };
const READ_LIMIT: RateLimit = { max: 240, windowSeconds: 60 };
const WRITE_LIMIT: RateLimit = { max: 40, windowSeconds: 60 };

export function clientIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "local"
  );
}

/** Session cookies are sent cross-site by some browsers, so writes must come from our own origin. */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const allowed = new Set([host, new URL(env().NEXT_PUBLIC_SITE_URL).host]);
  let originHost: string | null = null;
  try {
    originHost = origin ? new URL(origin).host : null;
  } catch {
    /* malformed origin is rejected below */
  }
  if (!originHost || !allowed.has(originHost)) throw forbidden("Cross-site request refused.");
}

function parse<S extends Schema>(schema: S, value: unknown, where: string): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw badRequest(
    `Check the ${where}.`,
    result.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
  );
}

/**
 * Wraps a route handler with validation, auth, rate limiting, logging and the
 * `{ data, meta }` / `{ error }` envelope used by every /api/v1 endpoint.
 */
export function route<
  P extends Schema | undefined = undefined,
  Q extends Schema | undefined = undefined,
  B extends Schema | undefined = undefined,
  A extends "user" | Role | undefined = undefined,
>(config: Config<P, Q, B, A>, handle: (ctx: Context<P, Q, B, A>) => Promise<Payload>) {
  return async (request: Request, segment: { params: Promise<Record<string, string | string[] | undefined>> }) => {
    const started = performance.now();
    const requestId = request.headers.get("x-request-id") ?? randomUUID();
    const url = new URL(request.url);
    const isWrite = !["GET", "HEAD"].includes(request.method);
    let status = 200;
    const headers = new Headers({ "x-request-id": requestId });
    try {
      if (isWrite) assertSameOrigin(request);
      // Without any sign-in set up there are no accounts to ask for, so reading stays open.
      const members = !config.open && authMode() !== "off";
      const viewer = config.auth || isWrite || members ? await getViewer() : null;
      const limit = config.limit ?? (isWrite ? WRITE_LIMIT : READ_LIMIT);
      const bucket = config.limit ? `${request.method}:${url.pathname.replace(/\d+/g, "#")}` : isWrite ? "write" : "read";
      const rate = await hit(`${bucket}:${viewer?.id ?? clientIp(request)}`, limit);
      headers.set("ratelimit-remaining", String(rate.remaining));
      headers.set("ratelimit-reset", String(rate.resetSeconds));
      if (!rate.allowed) {
        headers.set("retry-after", String(rate.resetSeconds));
        throw new ApiError(429, "rate_limited", `Too many requests. Try again in ${rate.resetSeconds} seconds.`);
      }
      if ((config.auth || members) && !viewer) throw unauthorized();
      if (config.auth && viewer) {
        if (config.auth !== "user" && RANK[viewer.role] < RANK[config.auth as Role]) throw forbidden();
      }
      let body: unknown;
      if (config.body) {
        if (Number(request.headers.get("content-length") ?? 0) > 100_000) throw new ApiError(413, "too_large", "That request is too large.");
        body = await request.json().catch(() => {
          throw badRequest("Send a JSON body.");
        });
      }
      const payload = await handle({
        params: (config.params ? parse(config.params, await segment.params, "address") : undefined) as Out<P>,
        query: (config.query ? parse(config.query, Object.fromEntries(url.searchParams), "filters") : undefined) as Out<Q>,
        body: (config.body ? parse(config.body, body, "form") : undefined) as Out<B>,
        viewer: viewer as Context<P, Q, B, A>["viewer"],
        request,
      });
      status = payload.status ?? 200;
      headers.set(
        "cache-control",
        config.cdnSeconds && !viewer ? `public, s-maxage=${config.cdnSeconds}, stale-while-revalidate=60` : "private, no-store",
      );
      return Response.json({ data: payload.data, ...(payload.meta ? { meta: payload.meta } : {}) }, { status, headers });
    } catch (err) {
      const known = err instanceof ApiError ? err : null;
      status = known?.status ?? 500;
      if (!known) {
        logger.error({ err, requestId, path: url.pathname }, "unhandled api error");
        Sentry.captureException(err);
      }
      headers.set("cache-control", "no-store");
      return Response.json(
        {
          error: known
            ? { code: known.code, message: known.message, details: known.details }
            : { code: "internal", message: "Something went wrong on our side. Try again shortly." },
          meta: { requestId },
        },
        { status, headers },
      );
    } finally {
      logger.info(
        { requestId, method: request.method, path: url.pathname, status, ms: Math.round(performance.now() - started) },
        "request",
      );
    }
  };
}

export const idParam = z.object({ id: z.coerce.number().int().positive() });
export const cuidParam = z.object({ id: z.string().min(8).max(40).regex(/^[a-z0-9]+$/i) });
export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(5_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(24),
});

export function pageMeta(page: number, pageSize: number, total: number) {
  return { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}
