import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://your-domain.invalid";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
const siteBase = new URL(`${siteUrl.replace(/\/$/, "")}${basePath}/`);
const mono = localFont({ src: "../public/fonts/CascadiaMono.ttf", variable: "--font-cascadia", display: "swap" });
export const metadata: Metadata = {
  title: "Ayush Thakor — Software Engineer",
  description:
    "Portfolio of Ayush Thakor, Software Engineer building full-stack applications, APIs, microservices, and AI tools.",
  metadataBase: siteBase,
  icons: { icon: "favicon.svg" },
  openGraph: {
    title: "Ayush Thakor — Software Engineer",
    description: "Software engineering, APIs, microservices, and AI tools.",
    type: "website",
    images: ["opengraph-image.svg"],
  },
  twitter: {
    card: "summary_large_image",
    title: "Ayush Thakor — Software Engineer",
    images: ["opengraph-image.svg"],
  },
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={mono.variable}>{children}</body>
    </html>
  );
}
