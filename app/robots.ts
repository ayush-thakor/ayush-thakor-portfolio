import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_SITE_URL || "https://your-domain.invalid";
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
  const site = `${base.replace(/\/$/, "")}${basePath}/`;
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: new URL("sitemap.xml", site).toString(),
  };
}
