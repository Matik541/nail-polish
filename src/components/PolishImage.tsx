"use client";


import { isDark } from "@/lib/color";
import type { Polish } from "@/lib/types";

// Jeden URL na Bloba – zdjęcia i tak są trzymane w pamięci w store, więc nie zwalniamy ich ręcznie.
const urlCache = new WeakMap<Blob, string>();

export function useObjectUrl(blob: Blob | undefined) {
  if (!blob || typeof window === "undefined") return undefined;
  let url = urlCache.get(blob);
  if (!url) {
    url = URL.createObjectURL(blob);
    urlCache.set(blob, url);
  }
  return url;
}

/** Zdjęcie lakieru, a gdy go brak – próbka koloru */
export function PolishImage({ polish, className = "" }: { polish: Polish; className?: string }) {
  const url = useObjectUrl(polish.photo);
  const bg = polish.hex ?? (polish.type === "color" ? "#e7e5e4" : "#fafaf9");
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt={polish.name} className={`object-cover ${className}`} loading="lazy" />;
  }
  return (
    <div
      className={`grid place-items-center text-xs font-semibold ${className}`}
      style={{ background: polish.type === "color" ? bg : `repeating-linear-gradient(45deg, ${bg}, ${bg} 8px, #f5f5f4 8px, #f5f5f4 16px)`, color: isDark(bg) ? "#fff" : "#57534e" }}
    >
      {polish.type === "color" ? "" : polish.type === "top" ? "TOP" : "BAZA"}
    </div>
  );
}

export function Swatch({ hex, size = 16, className = "" }: { hex?: string; size?: number; className?: string }) {
  return (
    <span
      className={`inline-block shrink-0 rounded-full border border-black/10 ${className}`}
      style={{ width: size, height: size, background: hex ?? "transparent" }}
    />
  );
}
