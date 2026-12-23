import type { Polish, Temperature } from "./types";

export interface RGB {
  r: number;
  g: number;
  b: number;
}
export interface HSL {
  h: number; // 0-360
  s: number; // 0-1
  l: number; // 0-1
}

export function normalizeHex(input: string | undefined | null): string | undefined {
  if (!input) return undefined;
  let v = input.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(v)) v = v.split("").map((c) => c + c).join("");
  if (!/^[0-9a-f]{6}$/.test(v)) return undefined;
  return `#${v}`;
}

export function hexToRgb(hex: string): RGB {
  const v = normalizeHex(hex) ?? "#000000";
  return {
    r: parseInt(v.slice(1, 3), 16),
    g: parseInt(v.slice(3, 5), 16),
    b: parseInt(v.slice(5, 7), 16),
  };
}

export function rgbToHex({ r, g, b }: RGB): string {
  const h = (n: number) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function hexToHsl(hex: string): HSL {
  const { r, g, b } = hexToRgb(hex);
  const rn = r / 255,
    gn = g / 255,
    bn = b / 255;
  const max = Math.max(rn, gn, bn),
    min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0,
    s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case rn:
        h = ((gn - bn) / d) % 6;
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
    }
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s, l };
}

/** Nasycenie "odczuwalne" (chroma w HSL, 0-1) – czerń/biel/szarość ≈ 0 */
export function chroma(hex: string): number {
  const { s, l } = hexToHsl(hex);
  return s * (1 - Math.abs(2 * l - 1));
}

// ---------- CIE Lab + deltaE (do wyszukiwania podobnych kolorów) ----------
function srgbToLinear(c: number) {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function hexToLab(hex: string): [number, number, number] {
  const { r, g, b } = hexToRgb(hex);
  const R = srgbToLinear(r),
    G = srgbToLinear(g),
    B = srgbToLinear(b);
  const X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const Y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const Z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(X),
    fy = f(Y),
    fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** CIE76 – wystarczająco dobre do "podobny kolor" */
export function deltaE(a: string, b: string): number {
  const [l1, a1, b1] = hexToLab(a);
  const [l2, a2, b2] = hexToLab(b);
  return Math.sqrt((l1 - l2) ** 2 + (a1 - a2) ** 2 + (b1 - b2) ** 2);
}

// ---------- Temperatura ----------
/**
 * Wynik "ciepłości": >0 ciepły, <0 zimny. Liczony jako chroma * cos(odległości od pomarańczu).
 * Oś ciepło/zimno: ~30° (pomarańcz) najcieplejszy, ~210° (błękit) najzimniejszy.
 * Neutralne (czerń, biel, szarość) mają wynik bliski 0.
 */
export function warmthScore(hex: string): number {
  const { h } = hexToHsl(hex);
  const c = chroma(hex);
  return c * Math.cos(((h - 30) * Math.PI) / 180);
}

export function autoTemperature(hex: string | undefined): Temperature | undefined {
  if (!hex) return undefined;
  return warmthScore(hex) > 0.03 ? "warm" : "cool";
}

export function polishTemperature(p: Polish): Temperature | undefined {
  if (p.type !== "color") return undefined;
  return p.temperature ?? autoTemperature(p.hex);
}

// ---------- Rodziny kolorów (do filtrów) ----------
export const FAMILIES = [
  { id: "red", label: "Czerwone", swatch: "#c8102e" },
  { id: "pink", label: "Różowe", swatch: "#f48fb1" },
  { id: "orange", label: "Pomarańczowe", swatch: "#f57c00" },
  { id: "yellow", label: "Żółte", swatch: "#fbc02d" },
  { id: "green", label: "Zielone", swatch: "#2e7d32" },
  { id: "blue", label: "Niebieskie", swatch: "#1565c0" },
  { id: "purple", label: "Fioletowe", swatch: "#7b1fa2" },
  { id: "nude", label: "Nude / brązy", swatch: "#c8a27c" },
  { id: "white", label: "Białe", swatch: "#f7f7f7" },
  { id: "grey", label: "Szare", swatch: "#9e9e9e" },
  { id: "black", label: "Czarne", swatch: "#151515" },
] as const;
export type FamilyId = (typeof FAMILIES)[number]["id"];

export function colorFamily(hex: string | undefined): FamilyId | undefined {
  if (!hex) return undefined;
  const { h, s, l } = hexToHsl(hex);
  const c = chroma(hex);
  if (l >= 0.9 && c < 0.25) return "white";
  if (l <= 0.13) return "black";
  if (c < 0.1 || s < 0.12) {
    const warmHue = h < 60 || h >= 330;
    if (warmHue && s >= 0.08 && l > 0.25) return "nude";
    if (l > 0.85) return "white";
    if (l < 0.2) return "black";
    return "grey";
  }
  if (h < 12 || h >= 345) return l > 0.68 ? "pink" : "red";
  if (h < 42) {
    if (l < 0.38 || s < 0.45 || l > 0.75) return "nude";
    return "orange";
  }
  if (h < 68) return s < 0.4 || l < 0.3 ? "nude" : "yellow";
  if (h < 170) return "green";
  if (h < 255) return "blue";
  if (h < 290) return "purple";
  return l > 0.42 ? "pink" : "purple";
}

/** Czy tekst na tym kolorze powinien być jasny */
export function isDark(hex: string): boolean {
  const { r, g, b } = hexToRgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b < 140;
}
