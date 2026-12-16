import type { Metadata } from "next";
import { Lilita_One, Nunito_Sans } from "next/font/google";
import { SITE_URL } from "./m/share";
import "./globals.css";

const display = Lilita_One({ weight: "400", subsets: ["latin"], variable: "--display" });
const body = Nunito_Sans({ subsets: ["latin"], variable: "--body" });

const title = "Memeostan: the best meme takes the throne";
const description =
  "A meme country. The ruler makes a decree, you post a meme and pick a side: obey or rebel. No sign-up.";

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
