import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";

import "../index.css";
import Providers from "@/components/providers";

// The main typeface.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

// IDs, code and eyebrow labels inside the signed-in app. Not preloaded: the landing page never uses it.
const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  preload: false,
});

export const metadata: Metadata = {
  title: "Hornet — Better evals, stronger agents",
  description:
    "Build, test, evaluate, and compare AI agents across models, frameworks, and providers.",
};

export const viewport: Viewport = {
  themeColor: "#12141c",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body className={`${inter.variable} ${jetbrains.variable} antialiased`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
