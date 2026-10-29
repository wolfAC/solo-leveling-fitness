import type { Metadata, Viewport } from "next";
import { Exo_2, Geist_Mono } from "next/font/google";

import { Providers } from "./providers";
import "./globals.css";

// Exo 2 is the closest match to the System window lettering
// (reference/ui-index.md → Typography).
const exo = Exo_2({
  variable: "--font-exo",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Solo Leveling: Arise",
  description: "Level up in real life.",
};

export const viewport: Viewport = {
  themeColor: "#05070d",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${exo.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
