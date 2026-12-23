import { blobToDataUrl, dataUrlToBlob } from "./image";
import type { Polish, SavedLayout, Settings } from "./types";

interface BackupFile {
  app: "lakiery";
  version: 1;
  exportedAt: string;
  settings: Settings;
  layout: SavedLayout | null;
  polishes: (Omit<Polish, "photo"> & { photo?: string })[];
}

export async function createBackup(polishes: Polish[], settings: Settings, layout: SavedLayout | null): Promise<Blob> {
  const items = await Promise.all(
    polishes.map(async ({ photo, ...rest }) => ({
      ...rest,
      photo: photo ? await blobToDataUrl(photo) : undefined,
    })),
  );
  const data: BackupFile = {
    app: "lakiery",
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    layout,
    polishes: items,
  };
  return new Blob([JSON.stringify(data)], { type: "application/json" });
}

export async function readBackup(file: Blob): Promise<{ polishes: Polish[]; settings?: Settings; layout?: SavedLayout | null }> {
  const data = JSON.parse(await file.text()) as BackupFile;
  if (data.app !== "lakiery" || !Array.isArray(data.polishes)) {
    throw new Error("To nie jest plik kopii zapasowej tej aplikacji.");
  }
  const polishes = await Promise.all(
    data.polishes.map(async ({ photo, ...rest }) => ({
      ...rest,
      photo: photo ? await dataUrlToBlob(photo) : undefined,
    })),
  );
  return { polishes, settings: data.settings, layout: data.layout };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
