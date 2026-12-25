"use client";

import { useEffect, useRef, useState } from "react";
import { sampleCanvas } from "@/lib/image";

/** Zdjęcie, w które można stuknąć palcem, żeby pobrać kolor lakieru */
export function PhotoColorPicker({ photo, onPick }: { photo: Blob; onPick: (hex: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [markerState, setMarker] = useState<{ x: number; y: number; photo: Blob } | null>(null);
  const marker = markerState?.photo === photo ? markerState : null;

  useEffect(() => {
    let cancelled = false;
    createImageBitmap(photo).then((bmp) => {
      if (cancelled || !canvasRef.current) return;
      const c = canvasRef.current;
      c.width = bmp.width;
      c.height = bmp.height;
      c.getContext("2d", { willReadFrequently: true })!.drawImage(bmp, 0, 0);
      bmp.close();
    });
    return () => {
      cancelled = true;
    };
  }, [photo]);

  const handle = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width;
    const ry = (e.clientY - rect.top) / rect.height;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    const radius = Math.max(2, Math.round(c.width / 150));
    onPick(sampleCanvas(ctx, rx * c.width, ry * c.height, radius));
    setMarker({ x: rx * 100, y: ry * 100, photo });
  };

  return (
    <div className="overflow-hidden rounded-2xl bg-stone-100">
      <div className="flex justify-center">
        <div className="relative">
          <canvas ref={canvasRef} onPointerDown={handle} className="block max-h-80 max-w-full cursor-crosshair touch-none" />
          {marker && (
            <span
              className="pointer-events-none absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,.5)]"
              style={{ left: `${marker.x}%`, top: `${marker.y}%` }}
            />
          )}
        </div>
      </div>
      <p className="bg-stone-800/80 px-3 py-1 text-center text-xs text-white">Stuknij w lakier na zdjęciu, aby pobrać kolor</p>
    </div>
  );
}
