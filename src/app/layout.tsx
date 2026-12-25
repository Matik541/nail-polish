import type { Metadata, Viewport } from "next";
import { AutoSync } from "@/components/AutoSync";
import { Nav } from "@/components/Nav";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Lakiery 💅", template: "%s · Lakiery" },
  description: "Kolekcja lakierów do paznokci z organizerem",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
  appleWebApp: { capable: true, title: "Lakiery", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#e11d48",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pl" className="h-full antialiased">
      <body className="min-h-full">
        <AutoSync />
        <Nav />
        <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-4 md:px-6 md:pb-12 md:pt-6">{children}</main>
      </body>
    </html>
  );
}
