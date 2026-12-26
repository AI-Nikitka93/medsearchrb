import type { Metadata } from "next";
import Script from "next/script";
import { Inter, Manrope } from "next/font/google";
import { TelegramInit } from "@/components/telegram-init";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "cyrillic"],
});

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin", "cyrillic"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://ai-nikitka93.github.io/medsearchrb/"),
  title: {
    default: "Каталог врачей и клиник Минска",
    template: "%s | Medsearch",
  },
  description:
    "Каталог врачей и клиник Минска: специальности, места приёма и ссылки на источники.",
  authors: [{ name: "Nikita", url: "https://t.me/AI_Nikitka93" }],
  creator: "AI_Nikitka93",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru" className={`${inter.variable} ${manrope.variable} h-full`}>
      <body className="min-h-full bg-page text-text antialiased">
        <Script
          src="https://telegram.org/js/telegram-web-app.js"
          strategy="afterInteractive"
        />
        <TelegramInit />
        {children}
      </body>
    </html>
  );
}
