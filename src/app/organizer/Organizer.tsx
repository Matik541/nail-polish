"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { BarcodeIcon, BarcodeScanner } from "@/components/BarcodeScanner";
import { PolishImage } from "@/components/PolishImage";
import { Sheet } from "@/components/Sheet";
import {
  computeOrganizer,
  layoutFromSaved,
  placeNewIntoSaved,
  slotLabelLong,
  toSavedLayout,
  unitKeysForPolish,
  type LayerView,
} from "@/lib/organizer";
import { saveLayout, useStore } from "@/lib/store";
import { polishQuantity, TYPE_LABELS, type Polish, type Settings } from "@/lib/types";

const LAYER_ICONS = ["✨", "🧴", "🎨", "🌈"];

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");

export function Organizer() {
  const { loaded, polishes, settings, layout } = useStore();
  const [mode, setMode] = useState<"saved" | "proposal">("saved");
  const [activeLayer, setActiveLayer] = useState<number>(0);
  const [find, setFind] = useState("");
  const [scanning, setScanning] = useState(false);
  const [selected, setSelected] = useState<Polish | null>(null);

  const proposal = useMemo(() => computeOrganizer(polishes, settings), [polishes, settings]);
  const saved = useMemo(() => (layout ? layoutFromSaved(polishes, layout, settings) : null), [polishes, layout, settings]);

  const showSaved = !!saved && mode === "saved";
  const view = showSaved ? saved! : proposal;
  const totalBottles = useMemo(() => polishes.reduce((sum, p) => sum + polishQuantity(p), 0), [polishes]);
  const unplaced = useMemo(() => saved?.unplaced ?? [], [saved]);
  const unplacedNames = useMemo(() => [...new Set(unplaced.map((p) => p.name))], [unplaced]);

  const matches = useMemo(() => {
    const t = norm(find.trim());
    if (!t) return null;
    return new Set(polishes.filter((p) => norm([p.name, p.brand, p.code, p.barcode].filter(Boolean).join(" ")).includes(t)).map((p) => p.id));
  }, [find, polishes]);

  // przy wyszukiwaniu przełącz na warstwę z pierwszym trafieniem
  const firstMatchLayer = useMemo(() => {
    if (!matches || !matches.size) return null;
    for (const id of matches) {
      const p = polishes.find((x) => x.id === id);
      if (!p) continue;
      for (const key of unitKeysForPolish(p)) {
        const ref = view.where.get(key);
        if (ref) return ref.layer;
      }
    }
    return null;
  }, [matches, view, polishes]);
  const shownLayer = firstMatchLayer ?? activeLayer;

  if (!loaded) return <p className="py-20 text-center text-stone-400">Wczytywanie…</p>;

  const capacity = settings.rows * settings.cols;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">Organizer</h1>
        <p className="text-sm text-stone-500">
          4 warstwy × {settings.cols}×{settings.rows} = {capacity * 4} miejsc ·{" "}
          {totalBottles !== polishes.length ? `masz ${totalBottles} szt. (${polishes.length} rodzajów)` : `masz ${polishes.length} lakierów`}
        </p>
      </div>

      {/* Status / akcje */}
      <div className="space-y-3 rounded-2xl border border-rose-100 bg-white p-4">
        {saved ? (
          <>
            <div className="flex rounded-xl bg-stone-100 p-1 text-sm">
              <button onClick={() => setMode("saved")} className={`flex-1 rounded-lg py-2 font-medium ${mode === "saved" ? "bg-white text-rose-700 shadow-sm" : "text-stone-500"}`}>
                📦 Mój układ
              </button>
              <button onClick={() => setMode("proposal")} className={`flex-1 rounded-lg py-2 font-medium ${mode === "proposal" ? "bg-white text-rose-700 shadow-sm" : "text-stone-500"}`}>
                🪄 Nowa propozycja
              </button>
            </div>
            {mode === "saved" ? (
              <>
                <p className="text-sm text-stone-600">
                  Zapisany układ z {new Date(layout!.savedAt).toLocaleDateString("pl-PL")}. Nowe lakiery nie przestawiają istniejących.
                </p>
                {unplaced.length > 0 && (
                  <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                    <p>
                      <b>{unplaced.length}</b> nowych lakierów / kopii nie ma jeszcze miejsca: {unplacedNames.slice(0, 5).join(", ")}
                      {unplacedNames.length > 5 && "…"}
                    </p>
                    <button className="btn-primary mt-2 w-full sm:w-auto" onClick={() => saveLayout(placeNewIntoSaved(polishes, layout!, settings))}>
                      Wstaw je w wolne miejsca
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <p className="text-sm text-stone-600">
                  Świeży, optymalny rozkład całej kolekcji (gradient kolorów). Przyjęcie go oznacza ponowne przełożenie lakierów.
                </p>
                <button
                  className="btn-primary w-full sm:w-auto"
                  onClick={() => {
                    if (confirm("Zastąpić zapisany układ nową propozycją?")) {
                      saveLayout(toSavedLayout(proposal, Date.now()));
                      setMode("saved");
                    }
                  }}
                >
                  ✅ Przełożyłem – zapisz ten układ
                </button>
              </>
            )}
          </>
        ) : (
          <>
            <p className="text-sm text-stone-600">
              🪄 Propozycja algorytmu: warstwa 1 – topy, warstwa 2 – bazy, warstwy 3 i 4 – jedna wspólna paleta kolorów ułożona tęczowo (czerwienie → pomarańcze → żółcie → zielenie → błękity → fiolety → róże), na końcu neutralne (biel → szarości → czerń). W każdym odcieniu od jasnego do ciemnego, a gradient przechodzi z warstwy 3 prosto do warstwy 4. Ułóż lakiery według siatki i zapisz układ – wtedy przy każdym lakierze zobaczysz, gdzie leży.
            </p>
            <button className="btn-primary w-full sm:w-auto" disabled={!polishes.length} onClick={() => saveLayout(toSavedLayout(proposal, Date.now()))}>
              ✅ Ułożyłem – zapisz ten układ
            </button>
          </>
        )}
      </div>

      <div className="flex gap-2">
        <input
          type="search"
          value={find}
          onChange={(e) => setFind(e.target.value)}
          placeholder="🔍 Gdzie jest…? (nazwa lub kod)"
          className="flex-1 rounded-full border border-stone-200 bg-white px-4 py-2.5 text-base outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
        />
        <button
          type="button"
          onClick={() => setScanning(true)}
          aria-label="Skanuj kod kreskowy"
          title="Skanuj kod kreskowy"
          className="grid shrink-0 place-items-center rounded-full border border-stone-200 bg-white px-3.5 text-stone-600 transition hover:bg-rose-50 hover:text-rose-700"
        >
          <BarcodeIcon className="h-5 w-5" />
        </button>
      </div>
      {matches && (
        <p className="text-sm text-stone-500">
          {matches.size === 0
            ? "Brak trafień"
            : [...matches]
                .slice(0, 3)
                .map((id) => {
                  const p = polishes.find((x) => x.id === id)!;
                  const locs = unitKeysForPolish(p)
                    .map((k) => view.where.get(k))
                    .filter((r): r is NonNullable<typeof r> => !!r)
                    .map((r) => slotLabelLong(r, settings));
                  if (locs.length) return `${p.name}: ${locs.join("; ")}`;
                  return `${p.name}: ${view.loose.some((l) => l.id === id) ? "luzem" : "brak miejsca"}`;
                })
                .join(" · ")}
        </p>
      )}

      {/* Telefon: zakładki warstw */}
      <div className="grid grid-cols-4 gap-1 rounded-xl bg-stone-100 p-1 lg:hidden">
        {view.layers.map((l) => {
          const used = l.slots.filter(Boolean).length;
          return (
            <button
              key={l.index}
              onClick={() => {
                setActiveLayer(l.index);
                setFind("");
              }}
              className={`rounded-lg px-1 py-1.5 text-center text-xs font-medium leading-tight ${shownLayer === l.index ? "bg-white text-rose-700 shadow-sm" : "text-stone-500"}`}
            >
              {LAYER_ICONS[l.index]} {l.name}
              <span className="block text-[10px] font-normal text-stone-400">
                {used}/{l.capacity}
              </span>
            </button>
          );
        })}
      </div>

      <div className="lg:hidden">
        <LayerGrid layer={view.layers[shownLayer]} settings={settings} matches={matches} onSelect={setSelected} />
      </div>
      <div className="hidden gap-6 lg:grid lg:grid-cols-2">
        {view.layers.map((l) => (
          <LayerGrid key={l.index} layer={l} settings={settings} matches={matches} onSelect={setSelected} showTitle />
        ))}
      </div>

      {view.loose.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <h2 className="font-semibold text-amber-900">Luzem ({view.loose.length}) – nie zmieściły się</h2>
          <p className="mb-3 text-sm text-amber-800">Zostają najpierw ulubione i najstarsze. Możesz zwiększyć liczbę miejsc w ustawieniach.</p>
          <div className="flex flex-wrap gap-2">
            {view.loose.map((p, idx) => (
              <button key={`${p.id}-${idx}`} onClick={() => setSelected(p)} className="flex items-center gap-2 rounded-full bg-white py-1 pl-1 pr-3 text-sm shadow-sm">
                <PolishImage polish={p} className="h-7 w-7 rounded-full" />
                {p.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {!polishes.length && (
        <p className="py-8 text-center text-stone-400">
          Najpierw <Link href="/dodaj" className="text-rose-600 underline">dodaj lakiery</Link>.
        </p>
      )}

      <Sheet open={!!selected} onClose={() => setSelected(null)} title={selected?.name ?? ""}>
        {selected && (
          <div className="flex gap-4">
            <PolishImage polish={selected} className="h-32 w-32 shrink-0 rounded-2xl" />
            <div className="space-y-1 text-sm">
              <p className="text-base font-semibold">{selected.name}</p>
              <p className="text-stone-500">{[selected.brand, selected.code, TYPE_LABELS[selected.type], selected.finish].filter(Boolean).join(" · ")}</p>
              {selected.hex && <p className="font-mono text-stone-500">{selected.hex}</p>}
              {selected.barcode && <p className="font-mono text-stone-500">🏷️ {selected.barcode}</p>}
              {polishQuantity(selected) > 1 && <p className="text-stone-600">📦 Ilość: {polishQuantity(selected)} szt.</p>}
              <div className="space-y-0.5 pt-2 font-medium text-rose-700">
                {(() => {
                  const locs = unitKeysForPolish(selected)
                    .map((k) => view.where.get(k))
                    .filter((r): r is NonNullable<typeof r> => !!r)
                    .map((r) => slotLabelLong(r, settings));
                  if (!locs.length) return <p>📍 Luzem</p>;
                  return locs.map((l, idx) => <p key={idx}>📍 {l}</p>);
                })()}
              </div>
              {selected.notes && <p className="pt-2 text-stone-600">{selected.notes}</p>}
            </div>
          </div>
        )}
      </Sheet>

      <BarcodeScanner open={scanning} onClose={() => setScanning(false)} onScan={(code) => setFind(code)} />
    </div>
  );
}

function LayerGrid({
  layer,
  settings,
  matches,
  onSelect,
  showTitle,
}: {
  layer: LayerView;
  settings: Settings;
  matches: Set<string> | null;
  onSelect: (p: Polish) => void;
  showTitle?: boolean;
}) {
  const used = layer.slots.filter(Boolean).length;
  return (
    <section className="rounded-3xl border border-stone-200 bg-white p-3 shadow-sm md:p-4">
      {showTitle && (
        <h2 className="mb-3 flex items-baseline justify-between font-semibold">
          <span>
            {LAYER_ICONS[layer.index]} Warstwa {layer.index + 1}: {layer.name}
          </span>
          <span className="text-sm font-normal text-stone-400">
            {used}/{layer.capacity}
          </span>
        </h2>
      )}
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `1.25rem repeat(${settings.cols}, minmax(0, 1fr))` }}>
        <span />
        {Array.from({ length: settings.cols }, (_, c) => (
          <span key={c} className="text-center text-[10px] text-stone-400">
            {c + 1}
          </span>
        ))}
        {Array.from({ length: settings.rows }, (_, r) => (
          <Row key={r} r={r} layer={layer} settings={settings} matches={matches} onSelect={onSelect} />
        ))}
      </div>
    </section>
  );
}

function Row({ r, layer, settings, matches, onSelect }: { r: number; layer: LayerView; settings: Settings; matches: Set<string> | null; onSelect: (p: Polish) => void }) {
  return (
    <>
      <span className="self-center text-center text-[10px] text-stone-400">{r + 1}</span>
      {Array.from({ length: settings.cols }, (_, c) => {
        const p = layer.slots[r * settings.cols + c];
        if (!p) return <span key={c} className="aspect-square rounded-full border border-dashed border-stone-200 bg-stone-50" />;
        const hit = matches?.has(p.id);
        const dim = matches && !hit;
        return (
          <button
            key={c}
            onClick={() => onSelect(p)}
            title={p.name}
            className={`relative aspect-square overflow-hidden rounded-full border border-black/10 transition ${dim ? "opacity-20" : ""} ${hit ? "z-10 scale-110 ring-4 ring-rose-500" : ""}`}
            style={{ background: p.hex ?? "#f5f5f4" }}
          >
            {!p.hex && <PolishImage polish={p} className="h-full w-full" />}
          </button>
        );
      })}
    </>
  );
}
