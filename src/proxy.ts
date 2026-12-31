import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { contentSecurityPolicy } from "@/server/security-headers";

const clerkConfigured = Boolean(process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
// Clerk loads its own script and frames, so in Clerk mode it adds its hosts to a strict policy.
const withClerk = clerkConfigured ? clerkMiddleware({ contentSecurityPolicy: { strict: true, directives: { "img-src": ["https://media.api-sports.io", "https://upload.wikimedia.org", "data:", "blob:"], "worker-src": ["blob:"], "object-src": ["none"], "frame-ancestors": ["none"] } } }) : null;

/**
 * Sets the content policy and attaches the Clerk session when Clerk is configured.
 * Authorisation happens next to the data, in the route wrapper and in pages, not here.
 */
export default function proxy(request: NextRequest, event: NextFetchEvent) {
  if (withClerk) return withClerk(request, event);
  if (request.nextUrl.pathname.startsWith("/api/")) return NextResponse.next();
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
