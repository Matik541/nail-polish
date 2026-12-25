"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { colorFamily, deltaE, FAMILIES, hexToHsl, normalizeHex, polishTemperature, type FamilyId } from "@/lib/color";
import { polishSlotLabel, polishSlotLabelsLong } from "@/lib/organizer";
import { deletePolish, useStore } from "@/lib/store";
import { polishQuantity, TYPE_LABELS, type Polish, type PolishType, type Temperature } from "@/lib/types";
import { BarcodeIcon, BarcodeScanner } from "./BarcodeScanner";
import { PolishForm } from "./PolishForm";
import { PolishImage, Swatch } from "./PolishImage";
import { Sheet } from "./Sheet";
import { Chip, Segmented } from "./ui";

type SortKey = "newest" | "name" | "brand" | "color";

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l");

export function Collection() {
  const { loaded, polishes, layout, settings, error } = useStore();
  const [q, setQ] = useState("");
  const [type, setType] = useState<PolishType | "all">("all");
  const [temp, setTemp] = useState<Temperature | null>(null);
  const [family, setFamily] = useState<FamilyId | null>(null);
  const [favOnly, setFavOnly] = useState(false);
  const [similar, setSimilar] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("newest");
  const [showFilters, setShowFilters] = useState(false);
  const [editing, setEditing] = useState<Polish | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scannedCode, setScannedCode] = useState<string | null>(null);

  const scannedMatch = useMemo(() => {
    const code = scannedCode?.trim();
    if (!code) return undefined;
    return polishes.find((p) => p.barcode?.trim() === code);
  }, [polishes, scannedCode]);

  const results = useMemo(() => {
    const terms = norm(q).split(/\s+/).filter(Boolean);
    let list = polishes.filter((p) => {
      if (type !== "all" && p.type !== type) return false;
      if (favOnly && !p.favorite) return false;
      if (temp && polishTemperature(p) !== temp) return false;
      const fam = colorFamily(p.hex);
      if (family && (p.type !== "color" || fam !== family)) return false;
      if (terms.length) {
        const famLabel = FAMILIES.find((f) => f.id === fam)?.label ?? "";
        const hay = norm([p.name, p.brand, p.code, p.barcode, p.notes, p.finish, famLabel, TYPE_LABELS[p.type]].filter(Boolean).join(" "));
        if (!terms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });

    const sim = normalizeHex(similar);
    if (sim) {
      list = list
        .filter((p) => p.hex)
        .map((p) => ({ p, d: deltaE(sim, p.hex!) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 24)
        .map((x) => x.p);
      return list;
    }

    const byName = (a: Polish, b: Polish) => a.name.localeCompare(b.name, "pl");
    switch (sort) {
      case "name":
        return list.sort(byName);
      case "brand":
        return list.sort((a, b) => (a.brand ?? "~").localeCompare(b.brand ?? "~", "pl") || byName(a, b));
      case "color":
        return list.sort((a, b) => {
          if (!a.hex || !b.hex) return Number(!a.hex) - Number(!b.hex);
          const ha = hexToHsl(a.hex),
            hb = hexToHsl(b.hex);
          return Math.floor(ha.h / 15) - Math.floor(hb.h / 15) || hb.l - ha.l;
        });
      default:
        return list.sort((a, b) => b.createdAt - a.createdAt);
    }
  }, [polishes, q, type, temp, family, favOnly, similar, sort]);

  const totalBottles = useMemo(() => polishes.reduce((sum, p) => sum + polishQuantity(p), 0), [polishes]);
  const counts = useMemo(() => {
    const c = { color: 0, base: 0, top: 0 };
    polishes.forEach((p) => (c[p.type] += polishQuantity(p)));
    return c;
  }, [polishes]);

  const activeFilters = Number(!!temp) + Number(!!family) + Number(favOnly) + Number(!!similar);

  if (!loaded) return <p className="py-20 text-center text-stone-400">Wczytywanie…</p>;
  if (error) return <p className="rounded-xl bg-red-50 p-4 text-red-700">Błąd bazy danych: {error}</p>;

  if (!polishes.length) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <div className="text-6xl">💅</div>
        <h1 className="mt-4 text-2xl font-semibold">Pusta kolekcja</h1>
        <p className="mt-2 text-stone-500">Dodaj pierwszy lakier – zrób zdjęcie buteleczki, wpisz nazwę i stuknij w kolor.</p>
        <Link href="/dodaj" className="btn-primary mt-6 inline-flex">
          + Dodaj lakier
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">Kolekcja</h1>
        <p className="text-sm text-stone-500">
          {totalBottles !== polishes.length ? `${totalBottles} szt. (${polishes.length} rodzajów)` : `${polishes.length} szt.`} · {counts.color} kol. · {counts.base} baz · {counts.top} top
        </p>
      </div>

      {/* Wyszukiwarka */}
      <div className="sticky top-0 z-20 -mx-4 space-y-2 bg-[#fffafb]/95 px-4 py-2 backdrop-blur md:top-[57px]">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <input
              type="search"
              value={q}
              onChange={(e) => {
                const next = e.target.value;
                setQ(next);
                if (scannedCode && next !== scannedCode) setScannedCode(null);
              }}
              placeholder="Szukaj: nazwa, marka, kod…"
              className="w-full rounded-full border border-stone-200 bg-white py-2.5 pl-10 pr-4 text-base outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
            />
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400">🔍</span>
          </div>
          <button
            type="button"
            onClick={() => setScanning(true)}
            aria-label="Skanuj kod kreskowy"
            title="Skanuj kod kreskowy"
            className="grid shrink-0 place-items-center rounded-full border border-stone-200 bg-white px-3.5 text-stone-600 transition hover:bg-rose-50 hover:text-rose-700"
          >
            <BarcodeIcon className="h-5 w-5" />
          </button>
          <button
            onClick={() => setShowFilters((s) => !s)}
            className={`relative rounded-full border px-4 text-sm font-medium ${showFilters ? "border-rose-500 bg-rose-50 text-rose-700" : "border-stone-200 bg-white text-stone-600"}`}
          >
            Filtry
            {activeFilters > 0 && (
              <span className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-rose-600 text-[11px] text-white">{activeFilters}</span>
            )}
          </button>
        </div>
        <Segmented
          size="sm"
          value={type}
          onChange={setType}
          options={[
            { value: "all", label: "Wszystkie" },
            { value: "color", label: "Kolory" },
            { value: "base", label: "Bazy" },
            { value: "top", label: "Topy" },
          ]}
        />
      </div>

      {scannedCode &&
        (scannedMatch ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <div className="min-w-0">
              <p className="font-medium">
                ✅ Masz już ten lakier: <b>{scannedMatch.name}</b>
                {polishQuantity(scannedMatch) > 1 ? ` (${polishQuantity(scannedMatch)} szt.)` : ""}
              </p>
              {polishSlotLabel(scannedMatch, layout, settings) && (
                <p className="text-xs text-emerald-800">
                  📍 {polishSlotLabel(scannedMatch, layout, settings)}
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setEditing(scannedMatch)}
                className="rounded-xl bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-700"
              >
                Otwórz
              </button>
              <button
                type="button"
                onClick={() => {
                  setScannedCode(null);
                  setQ("");
                }}
                aria-label="Zamknij wynik skanowania"
                className="rounded-xl px-2 py-1.5 text-emerald-800 hover:bg-emerald-100"
              >
                ✕
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p className="min-w-0">
              🆕 Brak kodu <span className="font-mono font-medium">{scannedCode}</span> w kolekcji
            </p>
            <div className="flex shrink-0 items-center gap-1.5">
              <Link
                href={`/dodaj?barcode=${encodeURIComponent(scannedCode)}`}
                className="btn-primary px-3 py-1.5 text-sm"
              >
                + Dodaj ten lakier
              </Link>
              <button
                type="button"
                onClick={() => {
                  setScannedCode(null);
                  setQ("");
                }}
                aria-label="Zamknij wynik skanowania"
                className="rounded-xl px-2 py-1.5 text-amber-800 hover:bg-amber-100"
              >
                ✕
              </button>
            </div>
          </div>
        ))}

      {showFilters && (
        <div className="space-y-3 rounded-2xl border border-rose-100 bg-white p-4">
          <div>
            <p className="label mb-2">Rodzina kolorów</p>
            <div className="flex flex-wrap gap-2">
              {FAMILIES.map((f) => (
                <Chip key={f.id} active={family === f.id} onClick={() => setFamily(family === f.id ? null : f.id)}>
                  <Swatch hex={f.swatch} size={14} /> {f.label}
                </Chip>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Chip active={temp === "warm"} onClick={() => setTemp(temp === "warm" ? null : "warm")}>
              🔥 Ciepłe
            </Chip>
            <Chip active={temp === "cool"} onClick={() => setTemp(temp === "cool" ? null : "cool")}>
              ❄️ Zimne
            </Chip>
            <Chip active={favOnly} onClick={() => setFavOnly(!favOnly)}>
              ❤️ Ulubione
            </Chip>
          </div>
          <div>
            <p className="label mb-2">Znajdź podobny kolor</p>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={similar ?? "#e11d48"}
                onChange={(e) => setSimilar(e.target.value)}
                className="h-10 w-14 cursor-pointer rounded-lg border border-stone-200 bg-white p-1"
              />
              <span className="text-sm text-stone-500">{similar ? "Pokazuję najbardziej podobne odcienie" : "Wybierz kolor, np. z sukienki 😉"}</span>
              {similar && (
                <button onClick={() => setSimilar(null)} className="ml-auto text-sm text-rose-600">
                  Wyczyść
                </button>
              )}
            </div>
          </div>
          {!similar && (
            <div className="flex items-center gap-2">
              <span className="label">Sortuj:</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="rounded-lg border border-stone-200 bg-white px-2 py-1.5">
                <option value="newest">Najnowsze</option>
                <option value="name">Nazwa</option>
                <option value="brand">Marka</option>
                <option value="color">Kolor (tęcza)</option>
              </select>
            </div>
          )}
          {activeFilters > 0 && (
            <button
              className="text-sm text-rose-600"
              onClick={() => {
                setTemp(null);
                setFamily(null);
                setFavOnly(false);
                setSimilar(null);
              }}
            >
              Wyczyść filtry
            </button>
          )}
        </div>
      )}

      {results.length === 0 ? (
        <p className="py-12 text-center text-stone-400">Nic nie znaleziono 🤷‍♀️</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {results.map((p) => {
            const loc = polishSlotLabel(p, layout, settings);
            const qty = polishQuantity(p);
            return (
              <li key={p.id}>
                <button onClick={() => setEditing(p)} className="group w-full overflow-hidden rounded-2xl border border-stone-100 bg-white text-left shadow-sm transition hover:shadow-md">
                  <div className="relative">
                    <PolishImage polish={p} className="aspect-square w-full" />
                    {qty > 1 && <span className="absolute left-2 top-2 rounded-full bg-rose-600/90 px-2 py-0.5 text-[11px] font-semibold text-white shadow">×{qty}</span>}
                    {p.favorite && <span className="absolute right-2 top-2 text-lg drop-shadow">❤️</span>}
                    {loc && <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white">{loc}</span>}
                  </div>
                  <div className="flex items-start gap-2 p-2.5">
                    {p.hex && <Swatch hex={p.hex} size={18} className="mt-0.5" />}
                    <div className="min-w-0">
                      <p className="truncate font-medium leading-tight">{p.name}</p>
                      <p className="truncate text-xs text-stone-500">
                        {[p.brand, p.code].filter(Boolean).join(" · ") || "\u00a0"}
                        {p.type !== "color" && <span className="ml-1 rounded bg-stone-100 px-1 text-[10px] uppercase">{TYPE_LABELS[p.type]}</span>}
                      </p>
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing?.name ?? ""}>
        {editing && (
          <>
            {(() => {
              const locs = polishSlotLabelsLong(editing, layout, settings);
              return locs.length > 0 ? (
                <div className="mb-4 space-y-1 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
                  {locs.map((l, idx) => (
                    <p key={idx}>📍 {l}</p>
                  ))}
                </div>
              ) : null;
            })()}
            <PolishForm
              key={editing.id}
              initial={editing}
              onSaved={() => setEditing(null)}
              onDelete={async () => {
                await deletePolish(editing.id);
                setEditing(null);
              }}
            />
          </>
        )}
      </Sheet>

      <BarcodeScanner
        open={scanning}
        onClose={() => setScanning(false)}
        onScan={(code) => {
          setQ(code);
          setScannedCode(code);
          setType("all");
          setTemp(null);
          setFamily(null);
          setFavOnly(false);
          setSimilar(null);
        }}
      />
    </div>
  );
}
