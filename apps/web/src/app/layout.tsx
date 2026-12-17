import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { t } from "@orbit/core/i18n";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = { title: t("app.name") };

// Runs before first paint so the stored theme never flashes the other one. "orbit-theme" is @orbit/ui THEME_STORAGE_KEY
// (a "use client" module, so its constants are not readable from this server component).
const themeScript = `try{var p=localStorage.getItem("orbit-theme");document.documentElement.dataset.theme=p==="dark"||(p!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches)?"dark":"light"}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
