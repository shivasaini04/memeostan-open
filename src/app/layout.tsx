import type { Metadata } from "next";
import { Lilita_One, Nunito_Sans } from "next/font/google";
import { SITE_URL } from "./share";
import "./globals.css";

const display = Lilita_One({ weight: "400", subsets: ["latin"], variable: "--display" });
const body = Nunito_Sans({ subsets: ["latin"], variable: "--body" });

const title = "Memeostan: obey or rebel?";
const description =
  "A country where nobody knows who you are. One law a day, and everyone votes: obey or rebel. If rebels win, the best rival law takes the throne.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title,
  description,
  openGraph: { type: "website", siteName: "Memeostan", title, description },
  twitter: { card: "summary_large_image", title, description },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
