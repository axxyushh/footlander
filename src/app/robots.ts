import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  if (env().APP_ENV !== "production") return { rules: { userAgent: "*", disallow: "/" } };
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/admin/", "/settings", "/notifications", "/watchlist", "/profile", "/sign-in", "/sign-up", "/unsubscribe"] }, sitemap: `${env().NEXT_PUBLIC_SITE_URL}/sitemap.xml` };
}
