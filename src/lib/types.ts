export type PolishType = "color" | "base" | "top";
export type Temperature = "warm" | "cool";

export const FINISHES = [
  "kremowy",
  "perłowy",
  "metaliczny",
  "shimmer",
  "brokat",
  "holo",
  "matowy",
  "żelowy",
  "magnetyczny",
  "termiczny",
  "inny",
] as const;
export type Finish = (typeof FINISHES)[number];

export interface Polish {
  id: string;
  /** Faktyczna nazwa koloru / produktu, np. "Ballet Slippers" */
  name: string;
  brand?: string;
  /** Numer / kod odcienia z buteleczki, np. "162" */
  code?: string;
  /** Kod kreskowy z opakowania (np. EAN-13) */
  barcode?: string;
  type: PolishType;
  /** Kolor w formacie #rrggbb (dla baz/topów opcjonalny) */
  hex?: string;
  /** Ręczne nadpisanie temperatury (null/undefined = automatycznie z koloru) */
  temperature?: Temperature | null;
  finish?: Finish;
  notes?: string;
  favorite?: boolean;
  /** Liczba sztuk / kopii tego samego lakieru (domyślnie 1) */
  quantity?: number;
  /** Skompresowane zdjęcie (JPEG) */
  photo?: Blob;
  createdAt: number;
  updatedAt: number;
}

export function polishQuantity(p: Pick<Polish, "quantity">): number {
  return Math.max(1, Math.floor(p.quantity ?? 1));
}

export const TYPE_LABELS: Record<PolishType, string> = {
  color: "Kolor",
  base: "Baza",
  top: "Top",
};

export const TEMPERATURE_LABELS: Record<Temperature, string> = {
  warm: "Ciepły",
  cool: "Zimny",
};

export interface SlotRef {
  layer: number; // 0-based index warstwy
  index: number; // 0-based index otworu w warstwie (row-major)
}

export interface SavedLayout {
  savedAt: number;
  /** id lakieru -> miejsce */
  slots: Record<string, SlotRef>;
}

export interface Settings {
  rows: number;
  cols: number;
  layerNames: [string, string, string, string];
}

export const DEFAULT_SETTINGS: Settings = {
  rows: 6,
  cols: 7,
  layerNames: ["Topy", "Bazy", "Kolory (1/2)", "Kolory (2/2)"],
};

export function normalizeSettings(s: Partial<Settings> | null | undefined): Settings {
  const merged: Settings = {
    rows: Number.isFinite(s?.rows) && (s?.rows ?? 0) >= 1 ? Math.floor(s!.rows!) : DEFAULT_SETTINGS.rows,
    cols: Number.isFinite(s?.cols) && (s?.cols ?? 0) >= 1 ? Math.floor(s!.cols!) : DEFAULT_SETTINGS.cols,
    layerNames: [
      s?.layerNames?.[0] ?? DEFAULT_SETTINGS.layerNames[0],
      s?.layerNames?.[1] ?? DEFAULT_SETTINGS.layerNames[1],
      s?.layerNames?.[2] ?? DEFAULT_SETTINGS.layerNames[2],
      s?.layerNames?.[3] ?? DEFAULT_SETTINGS.layerNames[3],
    ],
  };
  if (merged.layerNames[2] === "Kolory ciepłe" && merged.layerNames[3] === "Kolory zimne") {
    merged.layerNames = [
      merged.layerNames[0],
      merged.layerNames[1],
      DEFAULT_SETTINGS.layerNames[2],
      DEFAULT_SETTINGS.layerNames[3],
    ];
  }
  return merged;
}

export type ServerPolishMeta = Omit<Polish, "photo"> & {
  hasPhoto?: boolean;
};

export interface ServerStoreData {
  version: 1;
  updatedAt: number;
  settings: Settings;
  settingsUpdatedAt: number;
  layout: SavedLayout | null;
  layoutUpdatedAt: number;
  polishes: ServerPolishMeta[];
  /** Mapa id -> timestamp usunięcia (tombstones) */
  deleted: Record<string, number>;
}
