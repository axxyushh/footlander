import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

/** Only pages that open without an account. */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = env().NEXT_PUBLIC_SITE_URL;
  return ["", "/data-sources", "/photo-credits"].map((p) => ({ url: `${base}${p}` }));
}
