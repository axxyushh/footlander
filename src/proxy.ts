import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { authMode } from "@/lib/env";
import { DEV_COOKIE, readDevSession } from "@/server/auth/dev-session";
import { isOpenPage } from "@/server/auth/open-pages";
import { contentSecurityPolicy } from "@/server/security-headers";

/** The API answers for itself, in its route wrapper. */
const needsAccount = (r: NextRequest) => !r.nextUrl.pathname.startsWith("/api/") && !isOpenPage(r.nextUrl.pathname);
function toSignIn(r: NextRequest) {
  const to = new URL("/sign-in", r.url);
  to.searchParams.set("next", r.nextUrl.pathname + r.nextUrl.search);
  return NextResponse.redirect(to);
}

const clerkConfigured = Boolean(process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
// Clerk loads its own script and frames, so in Clerk mode it adds its hosts to a strict policy.
const withClerk = clerkConfigured ? clerkMiddleware(async (auth, request) => { if (needsAccount(request) && !(await auth()).userId) return toSignIn(request); }, { contentSecurityPolicy: { strict: true, directives: { "img-src": ["https://media.api-sports.io", "https://upload.wikimedia.org", "https://thumb.wikimedia.org", "https://r2.thesportsdb.com", "https://crests.football-data.org", "data:", "blob:"], "worker-src": ["blob:"], "object-src": ["none"], "frame-ancestors": ["none"] } } }) : null;

/**
 * Sets the content policy, attaches the Clerk session, and sends visitors without an account to
 * sign-in for every page but the open ones. What a signed-in person may do is decided next to the
 * data, in the route wrapper and in pages, not here.
 */
export default function proxy(request: NextRequest, event: NextFetchEvent) {
  if (withClerk) return withClerk(request, event);
  if (request.nextUrl.pathname.startsWith("/api/")) return NextResponse.next();
  if (authMode() === "dev" && needsAccount(request) && !readDevSession(request.cookies.get(DEV_COOKIE)?.value)) return toSignIn(request);
  const nonce = btoa(crypto.randomUUID());
  const policy = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development");
  // Next reads the nonce from the request's policy header and puts it on its own scripts.
  const headers = new Headers(request.headers);
  headers.set("content-security-policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("content-security-policy", policy);
  return response;
}

export const config = {
  matcher: ["/((?!_next|api/health|flags/|.*\\.(?:svg|png|jpg|jpeg|webp|ico|css|js|woff2?|txt|xml|webmanifest)$).*)"],
};
