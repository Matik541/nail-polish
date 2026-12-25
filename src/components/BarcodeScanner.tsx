"use client";

import { useEffect, useRef, useState } from "react";
import { Sheet } from "./Sheet";

const NATIVE_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"] as const;

interface DetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorInstance {
  detect(source: ImageBitmapSource): Promise<DetectedBarcode[]>;
}

interface BarcodeDetectorCtor {
  new (options?: { formats?: readonly string[] }): BarcodeDetectorInstance;
}

type WindowWithBarcodeDetector = Window & {
  BarcodeDetector?: BarcodeDetectorCtor;
};

interface LuminanceFrame {
  lum: Uint8ClampedArray;
  width: number;
  height: number;
}

type DecodeLuminanceFn = (
  lum: Uint8ClampedArray,
  width: number,
  height: number,
  tryRotated: boolean,
) => string | null;

function rgbaToLuminance(rgba: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const size = width * height;
  const lum = new Uint8ClampedArray(size);
  for (let i = 0, p = 0; i < size; i++, p += 4) {
    lum[i] = (rgba[p] + (rgba[p + 1] << 1) + rgba[p + 2]) >> 2;
  }
  return lum;
}

function rotateLuminance90(lum: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    const dstX = height - 1 - y;
    for (let x = 0; x < width; x++) {
      out[x * height + dstX] = lum[rowOffset + x];
    }
  }
  return out;
}

function grabLuminanceFromSource(
  source: HTMLVideoElement | ImageBitmap | HTMLImageElement,
  canvas: HTMLCanvasElement,
  maxWidth = 960,
): LuminanceFrame | null {
  const srcW =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source instanceof HTMLImageElement
        ? source.naturalWidth
        : source.width;
  const srcH =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source instanceof HTMLImageElement
        ? source.naturalHeight
        : source.height;
  if (srcW <= 0 || srcH <= 0) return null;

  const scale = srcW > maxWidth ? maxWidth / srcW : 1;
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  return { lum: rgbaToLuminance(data, width, height), width, height };
}

function loadImageElement(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

async function createZxingDecoder(): Promise<DecodeLuminanceFn> {
  const {
    BarcodeFormat,
    BinaryBitmap,
    DecodeHintType,
    HybridBinarizer,
    MultiFormatOneDReader,
    QRCodeReader,
    RGBLuminanceSource,
  } = await import("@zxing/library");

  const hints = new Map<number, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.CODE_128,
    BarcodeFormat.CODE_39,
    BarcodeFormat.ITF,
  ]);
  hints.set(DecodeHintType.TRY_HARDER, true);

  const oneDReader = new MultiFormatOneDReader(hints);
  const qrReader = new QRCodeReader();
  const qrHints = new Map<number, unknown>([[DecodeHintType.TRY_HARDER, true]]);

  const makeBitmap = (lum: Uint8ClampedArray, w: number, h: number) =>
    new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(lum, w, h)));

  return (lum, width, height, tryRotated) => {
    const bitmap = makeBitmap(lum, width, height);

    try {
      const text = oneDReader.decode(bitmap, hints).getText()?.trim();
      if (text) return text;
    } catch {}

    try {
      const text = qrReader.decode(bitmap, qrHints).getText()?.trim();
      if (text) return text;
    } catch {}

    if (tryRotated) {
      try {
        const rotated = rotateLuminance90(lum, width, height);
        const text = oneDReader.decode(makeBitmap(rotated, height, width), hints).getText()?.trim();
        if (text) return text;
      } catch {}
    }

    return null;
  };
}

function getNativeDetector(): BarcodeDetectorInstance | null {
  if (typeof window === "undefined") return null;
  const Ctor = (window as WindowWithBarcodeDetector).BarcodeDetector;
  if (!Ctor) return null;
  try {
    return new Ctor({ formats: NATIVE_FORMATS });
  } catch {
    return null;
  }
}

export function BarcodeIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
      <path d="M3 6v12M6 6v12M9 6v12M13 6v12M15 6v12M18 6v12M21 6v12" />
    </svg>
  );
}

export function BarcodeScanner({
  open,
  onClose,
  onScan,
}: {
  open: boolean;
  onClose: () => void;
  onScan: (code: string) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Skanuj kod kreskowy">
      {open && <ScannerBody onClose={onClose} onScan={onScan} />}
    </Sheet>
  );
}

function ScannerBody({
  onClose,
  onScan,
}: {
  onClose: () => void;
  onScan: (code: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const callbacksRef = useRef({ onClose, onScan });
  const doneRef = useRef(false);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMessage, setPhotoMessage] = useState<string | null>(null);

  useEffect(() => {
    callbacksRef.current = { onClose, onScan };
  }, [onClose, onScan]);

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        stream = null;
      }
    };

    const finishWithCode = (raw: string) => {
      const code = raw.trim();
      if (!code || doneRef.current || cancelled) return;
      doneRef.current = true;
      navigator.vibrate?.(80);
      cleanup();
      callbacksRef.current.onScan(code);
      callbacksRef.current.onClose();
    };

    async function start() {
      await Promise.resolve();
      if (cancelled) return;

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          "Kamera na żywo jest niedostępna w tym trybie (np. połączenie HTTP na telefonie). Użyj przycisku „Skanuj ze zdjęcia” poniżej.",
        );
        return;
      }

      try {
        const media = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
          audio: false,
        });
        if (cancelled) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = media;

        const videoEl = videoRef.current;
        if (!videoEl) {
          cleanup();
          return;
        }
        videoEl.srcObject = media;
        await videoEl.play().catch(() => {});
        if (cancelled) {
          cleanup();
          return;
        }
        setCameraReady(true);

        const detector = getNativeDetector();
        if (detector) {
          let lastScan = 0;
          const loop = (now: number) => {
            if (cancelled || doneRef.current) return;
            if (now - lastScan >= 150 && videoEl.readyState >= 2) {
              lastScan = now;
              detector
                .detect(videoEl)
                .then((codes) => {
                  const value = codes.find((c) => c.rawValue?.trim())?.rawValue;
                  if (value) finishWithCode(value);
                })
                .catch(() => {})
                .finally(() => {
                  if (!cancelled && !doneRef.current) {
                    rafId = requestAnimationFrame(loop);
                  }
                });
              return;
            }
            rafId = requestAnimationFrame(loop);
          };
          rafId = requestAnimationFrame(loop);
          return;
        }

        const decodeLuminance = await createZxingDecoder();
        if (cancelled || doneRef.current) {
          cleanup();
          return;
        }
        const canvas = document.createElement("canvas");
        let lastScan = 0;
        let frameCount = 0;
        const loop = (now: number) => {
          if (cancelled || doneRef.current) return;
          if (now - lastScan >= 180 && videoEl.readyState >= 2) {
            lastScan = now;
            const frame = grabLuminanceFromSource(videoEl, canvas, 960);
            if (frame) {
              const code = decodeLuminance(frame.lum, frame.width, frame.height, frameCount % 2 === 1);
              frameCount++;
              if (code) {
                finishWithCode(code);
                return;
              }
            }
          }
          rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);
      } catch (e) {
        if (cancelled) return;
        const msg = e instanceof Error ? e.message : String(e);
        if (/denied|permission|notallowed/i.test(msg)) {
          setCameraError("Brak zgody na dostęp do kamery. Możesz użyć przycisku „Skanuj ze zdjęcia”.");
        } else {
          setCameraError("Nie udało się uruchomić kamery. Możesz użyć przycisku „Skanuj ze zdjęcia”.");
        }
      }
    }

    start();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, []);

  async function handlePhotoFile(file: File | undefined) {
    if (!file || doneRef.current) return;
    setPhotoBusy(true);
    setPhotoMessage(null);

    let code: string | null = null;
    let bmp: ImageBitmap | null = null;
    let fallbackImg: HTMLImageElement | null = null;
    try {
      try {
        bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      } catch {
        fallbackImg = await loadImageElement(file);
      }

      const detector = getNativeDetector();
      if (detector && (bmp || fallbackImg)) {
        try {
          const codes = await detector.detect((bmp ?? fallbackImg)!);
          code = codes.find((c) => c.rawValue?.trim())?.rawValue?.trim() ?? null;
        } catch {
          // Przejdź do ZXing w razie problemu z natywnym detektorem
        }
      }

      if (!code && (bmp || fallbackImg)) {
        const canvas = document.createElement("canvas");
        const frame = grabLuminanceFromSource((bmp ?? fallbackImg)!, canvas, 1280);
        if (frame) {
          const decodeLuminance = await createZxingDecoder();
          code = decodeLuminance(frame.lum, frame.width, frame.height, true);
        }
      }

      if (code) {
        if (doneRef.current) return;
        doneRef.current = true;
        navigator.vibrate?.(80);
        callbacksRef.current.onScan(code);
        callbacksRef.current.onClose();
        return;
      }

      setPhotoMessage("Nie rozpoznano kodu kreskowego na zdjęciu. Spróbuj bliżej i w lepszym świetle.");
    } catch {
      setPhotoMessage("Nie udało się odczytać zdjęcia. Spróbuj ponownie.");
    } finally {
      bmp?.close();
      setPhotoBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {!cameraError ? (
        <div className="relative overflow-hidden rounded-2xl bg-black">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="block aspect-[4/3] w-full object-cover"
          />
          {/* Celownik */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
            <div className="relative h-32 w-full max-w-xs rounded-2xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]">
              <div className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 bg-rose-500/90 shadow-[0_0_8px_rgba(244,63,94,0.85)]" />
            </div>
          </div>
          {!cameraReady && (
            <div className="absolute inset-0 grid place-items-center bg-black/70 text-sm text-white">
              Uruchamianie kamery…
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          ⚠️ {cameraError}
        </div>
      )}

      {!cameraError && (
        <p className="text-center text-sm text-stone-500">
          Skieruj kamerę na kod kreskowy (EAN, UPC, Code 128 lub QR).
        </p>
      )}

      {photoMessage && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{photoMessage}</p>
      )}

      <div className="flex flex-col gap-2">
        <button
          type="button"
          disabled={photoBusy}
          onClick={() => fileRef.current?.click()}
          className="btn-secondary w-full gap-2"
        >
          {photoBusy ? "Odczytywanie zdjęcia…" : "📷 Skanuj ze zdjęcia"}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            handlePhotoFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
}
