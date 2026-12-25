import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lakiery – kolekcja",
    short_name: "Lakiery",
    description: "Kolekcja lakierów do paznokci z organizerem",
    start_url: "/",
    display: "standalone",
    background_color: "#fffafb",
    theme_color: "#e11d48",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
