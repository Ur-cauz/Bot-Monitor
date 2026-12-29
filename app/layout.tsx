import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";

import "./globals.css";

const font = localFont({ src: "./font.woff2", weight: "400 900", variable: "--font" });

export const metadata: Metadata = {
  title: "Bot Monitor",
  description: "Watch, restart and stop the bots running on a phone in Termux.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#04202c", colorScheme: "dark" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={font.variable}>
      <body>{children}</body>
    </html>
  );
}
