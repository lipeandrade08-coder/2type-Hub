import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import Image from "next/image";
import Link from "next/link";
import "./globals.css";

const inter = localFont({ src: "./fonts/inter.woff2", variable: "--font-inter", weight: "400 800", display: "swap", preload: false });
const syne = localFont({ src: "./fonts/syne.woff2", variable: "--font-syne", weight: "600 800", display: "swap" });

export const viewport: Viewport = { themeColor: "#0d0010", colorScheme: "dark", viewportFit: "cover" };

export const metadata: Metadata = {
  title: "2Type Hub",
  description: "Painel interno de demandas da 2Type",
  robots: { index: false, follow: false },
  manifest: "/manifest.webmanifest",
  icons: { icon: "/brand/hub-192.png", apple: "/brand/hub-192.png" },
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={`${inter.variable} ${syne.variable}`}>
      <body>
        <header className="top">
          <Link href="/dashboard" className="brand" prefetch={false}>
            <Image src="/brand/hub-logo-96.webp" alt="" width={44} height={44} className="brand-logo" unoptimized preload />
            <span>2<span className="brand-highlight">Type</span> <small>Hub</small></span>
          </Link>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
