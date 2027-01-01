import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

export default function manifest(): MetadataRoute.Manifest {
  return { name: SITE.name, short_name: SITE.name, description: SITE.description, start_url: "/", display: "standalone", background_color: "#101312", theme_color: "#101312", icons: [{ src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/brand/logo-512.png", sizes: "512x512", type: "image/png" }, { src: "/brand/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }, { src: "/icon.svg", sizes: "any", type: "image/svg+xml" }] };
}
