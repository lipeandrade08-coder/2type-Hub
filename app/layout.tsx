import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "2Type Hub",
  description: "Painel interno de demandas da 2Type",
  robots: { index: false, follow: false },
  icons: { icon: "/brand/2type-icon.jpg", apple: "/brand/2type-icon.jpg" },
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>
        <header className="top">
          <Link href="/" className="brand">
            <Image src="/brand/2type-logo.jpeg" alt="" width={44} height={44} className="brand-logo" preload />
            <span>2TYPE <small>HUB</small></span>
          </Link>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
