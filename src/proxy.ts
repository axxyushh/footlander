import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";

const clerkConfigured = Boolean(process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
const withClerk = clerkConfigured ? clerkMiddleware() : null;

/**
 * Attaches the Clerk session when Clerk is configured. Authorisation itself happens in
 * the route wrapper and in pages, next to the data, not here.
 */
export default function proxy(request: NextRequest, event: NextFetchEvent) {
  return withClerk ? withClerk(request, event) : NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next|api/health|.*\\.(?:svg|png|jpg|jpeg|webp|ico|css|js|woff2?|txt|xml|webmanifest)$).*)"],
};
