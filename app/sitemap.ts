import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL || "https://your-domain.invalid";
  return [{ url: new URL("/", base).toString(), changeFrequency: "monthly", priority: 1 }];
}
