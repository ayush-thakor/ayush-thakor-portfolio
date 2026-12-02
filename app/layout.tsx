import type { Metadata } from "next";
import "./globals.css";
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://your-domain.invalid";
export const metadata: Metadata = {
  title: "Ayush Thakor — Software Engineer",
  description:
    "Portfolio of Ayush Thakor, Software Engineer building full-stack applications, APIs, microservices, and AI tools.",
  metadataBase: new URL(siteUrl),
  icons: { icon: "/favicon.svg" },
  openGraph: {
    title: "Ayush Thakor — Software Engineer",
    description: "Software engineering, APIs, microservices, and AI tools.",
    type: "website",
    images: ["/opengraph-image.svg"],
  },
  twitter: {
    card: "summary_large_image",
    title: "Ayush Thakor — Software Engineer",
    images: ["/opengraph-image.svg"],
  },
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
