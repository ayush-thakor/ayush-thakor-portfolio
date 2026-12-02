import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL || "https://your-domain.invalid";
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
  return [{ url: new URL(`${basePath}/`, `${base.replace(/\/$/, "")}/`).toString(), changeFrequency: "monthly", priority: 1 }];
}
