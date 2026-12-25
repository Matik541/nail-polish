/**
 * Algorytm rozkładu lakierów w organizerze.
 *
 * 4 warstwy: [Topy, Bazy, Kolory ciepłe, Kolory zimne], każda ma rows x cols otworów.
 * Każda kopia (quantity > 1) zajmuje osobny otwór – stoi obok siebie.
 *
 * 1. Podział:  top -> warstwa 0, baza -> warstwa 1, kolory -> ciepłe/zimne
 *    (wg ręcznego ustawienia albo automatycznie z "wyniku ciepłości" koloru).
 * 2. Balansowanie: jeśli jedna z warstw kolorów jest przepełniona, a druga ma wolne
 *    miejsca, przenosimy kolory "graniczne" (najbliżej neutralnego, np. beże, szarości,
 *    fiolety-magenty) – nigdy te z ręcznie ustawioną temperaturą.
 *    Analogicznie nadmiar topów może trafić do warstwy baz i odwrotnie.
 * 3. Nadmiar, który się nie mieści -> "luzem" (najpierw zostają ulubione i najstarsze).
 * 4. Sortowanie w warstwie tak, by tworzyła się tęcza/gradient:
 *    - ciepłe: żółte -> pomarańczowe -> czerwone -> różowe -> magenta, potem neutralne,
 *    - zimne: zielone -> turkus -> niebieskie -> fiolet, potem szarości/biel/czerń,
 *    - w obrębie odcienia od jasnego do ciemnego.
 *    Wypełnianie rzędami od lewej do prawej, od góry.
 */
import { chroma, hexToHsl, warmthScore } from "./color";
import { polishQuantity, type Polish, type SavedLayout, type Settings, type SlotRef } from "./types";

export interface LayerView {
  index: number;
  name: string;
  capacity: number;
  slots: (Polish | null)[];
}

export interface OrganizerResult {
  layers: LayerView[];
  loose: Polish[];
  looseKeys: string[];
  where: Map<string, SlotRef>;
}

const HUE_BUCKET = 15;

export function unitKeyFor(id: string, copyIndex: number): string {
  return copyIndex === 0 ? id : `${id}#${copyIndex + 1}`;
}

export function unitKeysForPolish(p: Polish): string[] {
  const qty = polishQuantity(p);
  return Array.from({ length: qty }, (_, i) => unitKeyFor(p.id, i));
}

function countUnits(list: Polish[]): number {
  return list.reduce((sum, p) => sum + polishQuantity(p), 0);
}

interface UnitEntry {
  unitKey: string;
  polish: Polish;
}

function expandUnits(list: Polish[]): UnitEntry[] {
  const out: UnitEntry[] = [];
  for (const p of list) {
    const qty = polishQuantity(p);
    for (let i = 0; i < qty; i++) {
      out.push({ unitKey: unitKeyFor(p.id, i), polish: p });
    }
  }
  return out;
}

function colorKey(p: Polish, layer: "warm" | "cool"): [number, number, number] {
  if (!p.hex) return [2, 0, 0];
  const { h, l } = hexToHsl(p.hex);
  const c = chroma(p.hex);
  if (c < 0.1) {
    // neutralne na końcu: od jasnych do ciemnych
    return [1, 0, -l];
  }
  const rotated = layer === "warm" ? (60 - h + 360) % 360 : (h - 75 + 360) % 360;
  return [0, Math.floor(rotated / HUE_BUCKET), -l];
}

function cmpKeys(a: number[], b: number[]) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

function textCmp(a: Polish, b: Polish) {
  return (a.brand ?? "").localeCompare(b.brand ?? "", "pl") || a.name.localeCompare(b.name, "pl");
}

/** Priorytet pozostania w organizerze: ulubione, potem najstarsze */
function keepPriority(a: Polish, b: Polish) {
  return Number(!!b.favorite) - Number(!!a.favorite) || a.createdAt - b.createdAt;
}

function warmth(p: Polish): number {
  if (p.temperature === "warm") return 1;
  if (p.temperature === "cool") return -1;
  return p.hex ? warmthScore(p.hex) - 0.03 : 0;
}

export function computeOrganizer(polishes: Polish[], settings: Settings): OrganizerResult {
  const capacity = settings.rows * settings.cols;
  const tops: Polish[] = [];
  const bases: Polish[] = [];
  const warm: Polish[] = [];
  const cool: Polish[] = [];

  for (const p of polishes) {
    if (p.type === "top") tops.push(p);
    else if (p.type === "base") bases.push(p);
    else if (warmth(p) > 0) warm.push(p);
    else cool.push(p);
  }

  // --- balansowanie kolorów ---
  const movable = (list: Polish[]) =>
    list.filter((p) => !p.temperature).sort((a, b) => Math.abs(warmth(a)) - Math.abs(warmth(b)));

  const rebalance = (from: Polish[], to: Polish[]) => {
    if (countUnits(from) <= capacity || countUnits(to) >= capacity) return;
    const candidates = movable(from);
    while (countUnits(from) > capacity && countUnits(to) < capacity && candidates.length) {
      const p = candidates.shift()!;
      const idx = from.indexOf(p);
      if (idx >= 0) {
        from.splice(idx, 1);
        to.push(p);
      }
    }
  };
  rebalance(warm, cool);
  rebalance(cool, warm);

  // --- topy <-> bazy ---
  const spill = (from: Polish[], to: Polish[]) => {
    if (countUnits(from) <= capacity) return;
    from.sort(keepPriority);
    while (countUnits(from) > capacity && countUnits(to) < capacity) to.push(from.pop()!);
  };
  spill(tops, bases);
  spill(bases, tops);

  // --- sortowanie, rozwinięcie kopii i nadmiar -> luzem ---
  const loose: Polish[] = [];
  const looseKeys: string[] = [];

  const placeGroup = (list: Polish[], sortFn: (a: Polish, b: Polish) => number): UnitEntry[] => {
    const keepOrder = [...list].sort(keepPriority);
    const keepCounts = new Map<string, number>();
    let remaining = capacity;
    for (const p of keepOrder) {
      const qty = polishQuantity(p);
      const keep = Math.max(0, Math.min(qty, remaining));
      keepCounts.set(p.id, keep);
      remaining -= keep;
    }

    const sorted = [...list].sort(sortFn);
    const kept: UnitEntry[] = [];
    for (const p of sorted) {
      const qty = polishQuantity(p);
      const keep = keepCounts.get(p.id) ?? 0;
      for (let i = 0; i < qty; i++) {
        const key = unitKeyFor(p.id, i);
        if (i < keep) {
          kept.push({ unitKey: key, polish: p });
        } else {
          loose.push(p);
          looseKeys.push(key);
        }
      }
    }
    return kept;
  };

  const groups: UnitEntry[][] = [
    placeGroup(tops, (a, b) => Number(a.type !== "top") - Number(b.type !== "top") || textCmp(a, b)),
    placeGroup(bases, (a, b) => Number(a.type !== "base") - Number(b.type !== "base") || textCmp(a, b)),
    placeGroup(warm, (a, b) => cmpKeys(colorKey(a, "warm"), colorKey(b, "warm")) || textCmp(a, b)),
    placeGroup(cool, (a, b) => cmpKeys(colorKey(a, "cool"), colorKey(b, "cool")) || textCmp(a, b)),
  ];

  const where = new Map<string, SlotRef>();
  const layers: LayerView[] = groups.map((units, layer) => {
    const slots: (Polish | null)[] = Array(capacity).fill(null);
    units.forEach((u, index) => {
      slots[index] = u.polish;
      where.set(u.unitKey, { layer, index });
    });
    return { index: layer, name: settings.layerNames[layer], capacity, slots };
  });

  return { layers, loose, looseKeys, where };
}

/** Docelowa warstwa dla pojedynczego lakieru (bez balansowania) */
export function preferredLayer(p: Polish): number {
  if (p.type === "top") return 0;
  if (p.type === "base") return 1;
  return warmth(p) > 0 ? 2 : 3;
}

/** Odtwarza widok z zapisanego (fizycznie ułożonego) układu */
export function layoutFromSaved(
  polishes: Polish[],
  saved: SavedLayout,
  settings: Settings,
): OrganizerResult & { unplaced: Polish[]; unplacedKeys: string[] } {
  const capacity = settings.rows * settings.cols;
  const layers: LayerView[] = [0, 1, 2, 3].map((index) => ({
    index,
    name: settings.layerNames[index],
    capacity,
    slots: Array(capacity).fill(null),
  }));
  const where = new Map<string, SlotRef>();
  const loose: Polish[] = [];
  const looseKeys: string[] = [];
  const unplaced: Polish[] = [];
  const unplacedKeys: string[] = [];

  for (const unit of expandUnits(polishes)) {
    const ref = saved.slots[unit.unitKey];
    if (!ref) {
      unplaced.push(unit.polish);
      unplacedKeys.push(unit.unitKey);
      continue;
    }
    if (ref.layer < 0) {
      loose.push(unit.polish);
      looseKeys.push(unit.unitKey);
      continue;
    }
    if (ref.layer > 3 || ref.index >= capacity || layers[ref.layer].slots[ref.index]) {
      unplaced.push(unit.polish);
      unplacedKeys.push(unit.unitKey);
      continue;
    }
    layers[ref.layer].slots[ref.index] = unit.polish;
    where.set(unit.unitKey, ref);
  }

  return { layers, loose, looseKeys, where, unplaced, unplacedKeys };
}

/** Zapisuje wynik algorytmu jako "ułożony" układ */
export function toSavedLayout(result: OrganizerResult, savedAt: number): SavedLayout {
  const slots: Record<string, SlotRef> = {};
  result.where.forEach((ref, key) => (slots[key] = ref));
  for (const key of result.looseKeys) slots[key] = { layer: -1, index: 0 };
  return { savedAt, slots };
}

/** Wstawia nowe lakiery / kopie w wolne miejsca właściwych warstw zapisanego układu (bez przestawiania reszty) */
export function placeNewIntoSaved(
  polishes: Polish[],
  saved: SavedLayout,
  settings: Settings,
): SavedLayout {
  const view = layoutFromSaved(polishes, saved, settings);
  const slots: Record<string, SlotRef> = {};
  view.where.forEach((ref, key) => (slots[key] = ref));
  for (const key of view.looseKeys) slots[key] = { layer: -1, index: 0 };

  for (let i = 0; i < view.unplaced.length; i++) {
    const p = view.unplaced[i];
    const key = view.unplacedKeys[i];
    const pref = preferredLayer(p);
    const order = pref >= 2 ? [pref, pref === 2 ? 3 : 2] : [pref, pref === 0 ? 1 : 0];
    let done = false;
    for (const layer of order) {
      const free = view.layers[layer].slots.findIndex((s) => s === null);
      if (free >= 0) {
        view.layers[layer].slots[free] = p;
        slots[key] = { layer, index: free };
        done = true;
        break;
      }
    }
    if (!done) slots[key] = { layer: -1, index: 0 };
  }
  return { ...saved, slots };
}

export function slotLabel(ref: SlotRef | undefined, settings: Settings): string | undefined {
  if (!ref) return undefined;
  if (ref.layer < 0) return "Luzem";
  const row = Math.floor(ref.index / settings.cols) + 1;
  const col = (ref.index % settings.cols) + 1;
  return `W${ref.layer + 1} · R${row} · M${col}`;
}

export function slotLabelLong(ref: SlotRef | undefined, settings: Settings): string | undefined {
  if (!ref) return undefined;
  if (ref.layer < 0) return "Luzem (poza organizerem)";
  const row = Math.floor(ref.index / settings.cols) + 1;
  const col = (ref.index % settings.cols) + 1;
  return `Warstwa ${ref.layer + 1} (${settings.layerNames[ref.layer]}), rząd ${row}, miejsce ${col}`;
}

export function polishSlotRefs(p: Polish, layout: SavedLayout | null): SlotRef[] {
  if (!layout) return [];
  const refs: SlotRef[] = [];
  for (const key of unitKeysForPolish(p)) {
    const ref = layout.slots[key];
    if (ref) refs.push(ref);
  }
  return refs;
}

export function polishSlotLabel(p: Polish, layout: SavedLayout | null, settings: Settings): string | undefined {
  const refs = polishSlotRefs(p, layout);
  if (!refs.length) return undefined;
  const primary = refs.find((r) => r.layer >= 0) ?? refs[0];
  const label = slotLabel(primary, settings);
  if (!label) return undefined;
  return refs.length > 1 ? `${label} (+${refs.length - 1})` : label;
}

export function polishSlotLabelsLong(p: Polish, layout: SavedLayout | null, settings: Settings): string[] {
  return polishSlotRefs(p, layout)
    .map((ref) => slotLabelLong(ref, settings))
    .filter((s): s is string => !!s);
}
