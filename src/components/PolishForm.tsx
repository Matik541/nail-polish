"use client";

import { useMemo, useRef, useState } from "react";
import { autoTemperature, colorFamily, FAMILIES, normalizeHex } from "@/lib/color";
import { compressImage } from "@/lib/image";
import { newId, savePolish, useStore } from "@/lib/store";
import { FINISHES, polishQuantity, TEMPERATURE_LABELS, TYPE_LABELS, type Finish, type Polish, type PolishType, type Temperature } from "@/lib/types";
import { BarcodeIcon, BarcodeScanner } from "./BarcodeScanner";
import { PhotoColorPicker } from "./PhotoColorPicker";
import { Segmented } from "./ui";

interface Props {
  initial?: Polish;
  /** Wartości startowe dla nowego lakieru (np. zapamiętana marka) */
  defaults?: Partial<Polish>;
  onSaved: (p: Polish, addAnother: boolean) => void;
  onDelete?: () => void;
}

const inputCls =
  "w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-base outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-100";

export function PolishForm({ initial, defaults, onSaved, onDelete }: Props) {
  const { polishes } = useStore();
  const [type, setType] = useState<PolishType>(initial?.type ?? defaults?.type ?? "color");
  const [name, setName] = useState(initial?.name ?? "");
  const [brand, setBrand] = useState(initial?.brand ?? defaults?.brand ?? "");
  const [code, setCode] = useState(initial?.code ?? "");
  const [barcode, setBarcode] = useState(initial?.barcode ?? defaults?.barcode ?? "");
  const [scanning, setScanning] = useState(false);
  const [hex, setHex] = useState<string>(initial?.hex ?? "");
  const [temperature, setTemperature] = useState<Temperature | null>(initial?.temperature ?? null);
  const [finish, setFinish] = useState<Finish | "">(initial?.finish ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [favorite, setFavorite] = useState(!!initial?.favorite);
  const [quantity, setQuantity] = useState(initial ? polishQuantity(initial) : 1);
  const [photo, setPhoto] = useState<Blob | undefined>(initial?.photo);
  const [matchedId, setMatchedId] = useState<string | null>(null);
  const [dismissedMatchId, setDismissedMatchId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const brands = useMemo(
    () => [...new Set(polishes.map((p) => p.brand?.trim()).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "pl")),
    [polishes],
  );

  const validHex = normalizeHex(hex);
  const auto = autoTemperature(validHex);
  const family = FAMILIES.find((f) => f.id === colorFamily(validHex));

  const matchedPolish = useMemo(
    () => (!initial && matchedId ? polishes.find((p) => p.id === matchedId) ?? null : null),
    [initial, matchedId, polishes],
  );

  const duplicate = useMemo(() => {
    const n = name.trim().toLowerCase();
    if (!n || matchedPolish) return undefined;
    return polishes.find(
      (p) =>
        p.id !== initial?.id &&
        p.name.trim().toLowerCase() === n &&
        (p.brand ?? "").trim().toLowerCase() === brand.trim().toLowerCase(),
    );
  }, [name, brand, polishes, initial?.id, matchedPolish]);

  const barcodeDuplicate = useMemo(() => {
    const b = barcode.trim();
    if (!b || matchedPolish) return undefined;
    return polishes.find((p) => p.id !== initial?.id && p.barcode?.trim() === b);
  }, [barcode, polishes, initial?.id, matchedPolish]);

  function findMatchByName(nextName: string, nextBrand: string): Polish | undefined {
    if (initial) return undefined;
    const n = nextName.trim().toLowerCase();
    if (!n) return undefined;
    const b = nextBrand.trim().toLowerCase();
    const sameName = polishes.filter((p) => p.name.trim().toLowerCase() === n);
    if (!sameName.length) return undefined;
    if (b) {
      return (
        sameName.find((p) => (p.brand ?? "").trim().toLowerCase() === b) ??
        sameName.find((p) => !(p.brand ?? "").trim())
      );
    }
    return sameName[0];
  }

  function applyMatch(match: Polish) {
    setMatchedId(match.id);
    setType(match.type);
    setBrand(match.brand ?? "");
    setCode(match.code ?? "");
    setBarcode((prev) => prev.trim() || match.barcode || "");
    setHex(match.hex ?? "");
    setTemperature(match.temperature ?? null);
    setFinish(match.finish ?? "");
    setNotes(match.notes ?? "");
    setFavorite(!!match.favorite);
    setPhoto((prev) => prev ?? match.photo);
  }

  function handleNameChange(nextName: string) {
    setName(nextName);
    if (initial) return;
    const match = findMatchByName(nextName, brand);
    if (match && match.id !== dismissedMatchId) {
      if (match.id !== matchedId) applyMatch(match);
    } else if (matchedId) {
      setMatchedId(null);
    }
  }

  function handleBrandChange(nextBrand: string) {
    setBrand(nextBrand);
    if (initial) return;
    const match = findMatchByName(name, nextBrand);
    if (match && match.id !== dismissedMatchId) {
      if (match.id !== matchedId) applyMatch(match);
    } else if (matchedId) {
      setMatchedId(null);
    }
  }

  function handleBarcodeValue(nextCode: string, fillName: boolean) {
    setBarcode(nextCode);
    if (initial) return;
    const b = nextCode.trim();
    if (!b) return;
    const match = polishes.find((p) => p.barcode?.trim() === b);
    if (match && match.id !== dismissedMatchId && match.id !== matchedId) {
      if (fillName || !name.trim()) setName(match.name);
      applyMatch(match);
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(undefined);
    try {
      setPhoto(await compressImage(file));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function submit(addAnother: boolean) {
    if (!name.trim()) {
      setError("Podaj nazwę lakieru.");
      return;
    }
    setBusy(true);
    const now = Date.now();
    const safeQty = Math.max(1, Math.min(99, Math.floor(quantity) || 1));
    const isCopyAdd = !initial && !!matchedPolish;
    const p: Polish = {
      id: isCopyAdd ? matchedPolish.id : (initial?.id ?? newId()),
      name: isCopyAdd ? matchedPolish.name : name.trim(),
      brand: brand.trim() || undefined,
      code: code.trim() || undefined,
      barcode: barcode.trim() || undefined,
      type,
      hex: validHex,
      temperature: type === "color" ? temperature : null,
      finish: finish || undefined,
      notes: notes.trim() || undefined,
      favorite,
      quantity: isCopyAdd ? polishQuantity(matchedPolish) + safeQty : safeQty,
      photo,
      createdAt: isCopyAdd ? matchedPolish.createdAt : (initial?.createdAt ?? now),
      updatedAt: now,
    };
    try {
      await savePolish(p);
      onSaved(p, addAnother);
      if (addAnother) {
        // zostawiamy typ i markę – przyspiesza wprowadzanie całej kolekcji
        setName("");
        setCode("");
        setBarcode("");
        setHex("");
        setTemperature(null);
        setNotes("");
        setFavorite(false);
        setQuantity(1);
        setMatchedId(null);
        setDismissedMatchId(null);
        setPhoto(undefined);
        setError(undefined);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch (e) {
      setError("Nie udało się zapisać: " + String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
    >
      {/* Zdjęcie */}
      <section className="space-y-2">
        {photo ? (
          <PhotoColorPicker photo={photo} onPick={(h) => setHex(h)} />
        ) : (
          <div className="grid h-36 place-items-center rounded-2xl border-2 border-dashed border-rose-200 bg-rose-50/50 text-sm text-stone-500">
            {busy ? "Przetwarzanie zdjęcia…" : "Brak zdjęcia"}
          </div>
        )}
        <div className="flex gap-2">
          <button type="button" onClick={() => cameraRef.current?.click()} className="btn-secondary flex-1">
            📷 Zrób zdjęcie
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} className="btn-secondary flex-1">
            🖼️ Z galerii
          </button>
          {photo && (
            <button type="button" onClick={() => setPhoto(undefined)} className="btn-secondary px-3" aria-label="Usuń zdjęcie">
              🗑️
            </button>
          )}
        </div>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (onFile(e.target.files?.[0]), (e.target.value = ""))} />
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => (onFile(e.target.files?.[0]), (e.target.value = ""))} />
      </section>

      {/* Typ */}
      <section className="space-y-1.5">
        <label className="label">Rodzaj</label>
        <Segmented
          value={type}
          onChange={setType}
          options={(["color", "base", "top"] as const).map((t) => ({ value: t, label: TYPE_LABELS[t] }))}
        />
      </section>

      {/* Nazwa */}
      <section className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <label className="label" htmlFor="name">
            Nazwa koloru *
          </label>
          <input id="name" className={inputCls} value={name} onChange={(e) => handleNameChange(e.target.value)} placeholder="np. Ballet Slippers" autoComplete="off" />
          {matchedPolish && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
              <span>
                📦 Masz już ten lakier (obecnie: <b>{polishQuantity(matchedPolish)} szt.</b>). Uzupełniono zdjęcie i dane — zapisanie zwiększy ilość o{" "}
                <b>+{quantity}</b> (razem: <b>{polishQuantity(matchedPolish) + quantity} szt.</b>).
              </span>
              <button
                type="button"
                onClick={() => {
                  setDismissedMatchId(matchedPolish.id);
                  setMatchedId(null);
                }}
                className="shrink-0 font-medium text-emerald-800 underline hover:text-emerald-950"
              >
                Dodaj jako osobny wpis
              </button>
            </div>
          )}
          {duplicate && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">⚠️ Taki lakier już jest w kolekcji!</p>
          )}
        </div>
        <div className="space-y-1.5">
          <label className="label" htmlFor="brand">
            Marka
          </label>
          <input id="brand" list="brands" className={inputCls} value={brand} onChange={(e) => handleBrandChange(e.target.value)} placeholder="np. Essie" autoComplete="off" />
          <datalist id="brands">
            {brands.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
        </div>
        <div className="space-y-1.5">
          <label className="label" htmlFor="code">
            Numer / kod
          </label>
          <input id="code" className={inputCls} value={code} onChange={(e) => setCode(e.target.value)} placeholder="np. 162" autoComplete="off" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <label className="label" htmlFor="barcode">
            Kod kreskowy (EAN)
          </label>
          <div className="flex gap-2">
            <input
              id="barcode"
              inputMode="numeric"
              className={inputCls + " font-mono"}
              value={barcode}
              onChange={(e) => handleBarcodeValue(e.target.value, false)}
              placeholder="np. 5901234567890"
              autoComplete="off"
            />
            {barcode && (
              <button
                type="button"
                className="btn-secondary shrink-0 px-3"
                onClick={() => setBarcode("")}
                aria-label="Wyczyść kod kreskowy"
              >
                ✕
              </button>
            )}
            <button
              type="button"
              onClick={() => setScanning(true)}
              className="btn-secondary shrink-0 gap-1.5 whitespace-nowrap px-3"
            >
              <BarcodeIcon className="h-5 w-5" /> Skanuj
            </button>
          </div>
          {barcodeDuplicate && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              ⚠️ Ten kod kreskowy jest już przypisany do: „{barcodeDuplicate.name}”
              {barcodeDuplicate.brand ? ` (${barcodeDuplicate.brand})` : ""}!
            </p>
          )}
        </div>
      </section>

      {/* Kolor */}
      <section className="space-y-2">
        <label className="label">Kolor {type !== "color" && <span className="font-normal text-stone-400">(opcjonalnie)</span>}</label>
        <div className="flex items-center gap-3">
          <input
            type="color"
            value={validHex ?? "#e11d48"}
            onChange={(e) => setHex(e.target.value)}
            className="h-12 w-14 shrink-0 cursor-pointer rounded-xl border border-stone-200 bg-white p-1"
            aria-label="Wybierz kolor"
          />
          <input className={inputCls + " font-mono"} value={hex} onChange={(e) => setHex(e.target.value)} placeholder="#rrggbb" />
          {hex && (
            <button type="button" className="btn-secondary px-3" onClick={() => setHex("")} aria-label="Wyczyść kolor">
              ✕
            </button>
          )}
        </div>
        {validHex && type === "color" && (
          <p className="text-sm text-stone-500">
            Rozpoznano: <b>{family?.label ?? "—"}</b>, {auto === "warm" ? "ciepły" : "zimny"}
          </p>
        )}
      </section>

      {type === "color" && (
        <section className="space-y-1.5">
          <label className="label">Temperatura (do organizera)</label>
          <Segmented
            value={temperature ?? "auto"}
            onChange={(v) => setTemperature(v === "auto" ? null : (v as Temperature))}
            options={[
              { value: "auto", label: `Auto${auto ? ` (${TEMPERATURE_LABELS[auto].toLowerCase()})` : ""}` },
              { value: "warm", label: "Ciepły" },
              { value: "cool", label: "Zimny" },
            ]}
          />
        </section>
      )}

      <section className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label className="label" htmlFor="finish">
            Wykończenie
          </label>
          <select id="finish" className={inputCls} value={finish} onChange={(e) => setFinish(e.target.value as Finish)}>
            <option value="">—</option>
            {FINISHES.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label className="label" htmlFor="quantity">
            {matchedPolish ? "Ile sztuk dodać" : "Ilość (szt.)"}
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn-secondary h-11 w-11 shrink-0 p-0 text-lg"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="Zmniejsz ilość"
            >
              −
            </button>
            <input
              id="quantity"
              type="number"
              min={1}
              max={99}
              inputMode="numeric"
              className={inputCls + " text-center font-semibold"}
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, Math.min(99, parseInt(e.target.value, 10) || 1)))}
            />
            <button
              type="button"
              className="btn-secondary h-11 w-11 shrink-0 p-0 text-lg"
              onClick={() => setQuantity((q) => Math.min(99, q + 1))}
              aria-label="Zwiększ ilość"
            >
              +
            </button>
          </div>
        </div>
        <label className="flex items-center gap-3 self-end rounded-xl border border-stone-200 px-3 py-2.5">
          <input type="checkbox" checked={favorite} onChange={(e) => setFavorite(e.target.checked)} className="h-5 w-5 accent-rose-600" />
          <span>❤️ Ulubiony</span>
        </label>
        <div className="space-y-1.5 sm:col-span-2">
          <label className="label" htmlFor="notes">
            Notatki
          </label>
          <textarea id="notes" rows={2} className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="np. kończy się, kupić nowy" />
        </div>
      </section>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="sticky bottom-0 -mx-1 flex flex-wrap gap-2 bg-white/95 px-1 py-3">
        {!initial && (
          <button type="button" disabled={busy} onClick={() => submit(true)} className="btn-primary flex-1">
            {matchedPolish ? `Zwiększ ilość (+${quantity}) i dodaj kolejny` : "Zapisz i dodaj kolejny"}
          </button>
        )}
        <button type="submit" disabled={busy} className={initial ? "btn-primary flex-1" : "btn-secondary flex-1"}>
          {initial
            ? "Zapisz zmiany"
            : matchedPolish
              ? `Zwiększ ilość (${polishQuantity(matchedPolish) + quantity} szt.)`
              : "Zapisz"}
        </button>
        {onDelete && (
          <button
            type="button"
            onClick={() => confirm(`Usunąć „${initial?.name}”?`) && onDelete()}
            className="rounded-xl px-4 py-3 font-medium text-red-600 hover:bg-red-50"
          >
            Usuń
          </button>
        )}
      </div>
      <BarcodeScanner open={scanning} onClose={() => setScanning(false)} onScan={(c) => handleBarcodeValue(c, true)} />
    </form>
  );
}
