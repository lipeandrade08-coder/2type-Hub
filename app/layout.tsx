import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "2Type Hub",
  description: "Painel interno de demandas da 2Type",
  robots: { index: false, follow: false },
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>
        <header className="top">
          <Link href="/" className="brand"><i aria-hidden="true">2</i><span>2TYPE <small>HUB</small></span></Link>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
