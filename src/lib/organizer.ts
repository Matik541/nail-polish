/**
 * Algorytm rozkładu lakierów w organizerze.
 *
 * 4 warstwy: [Topy, Bazy, Kolory ciepłe, Kolory zimne], każda ma rows x cols otworów.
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
import type { Polish, SavedLayout, Settings, SlotRef } from "./types";

export interface LayerView {
  index: number;
  name: string;
  capacity: number;
  slots: (Polish | null)[];
}

export interface OrganizerResult {
  layers: LayerView[];
  loose: Polish[];
  where: Map<string, SlotRef>;
}

const HUE_BUCKET = 15;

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
  return (
    (a.brand ?? "").localeCompare(b.brand ?? "", "pl") || a.name.localeCompare(b.name, "pl")
  );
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
    list
      .filter((p) => !p.temperature)
      .sort((a, b) => Math.abs(warmth(a)) - Math.abs(warmth(b)));

  const rebalance = (from: Polish[], to: Polish[]) => {
    if (from.length <= capacity || to.length >= capacity) return;
    const candidates = movable(from);
    while (from.length > capacity && to.length < capacity && candidates.length) {
      const p = candidates.shift()!;
      from.splice(from.indexOf(p), 1);
      to.push(p);
    }
  };
  rebalance(warm, cool);
  rebalance(cool, warm);

  // --- topy <-> bazy ---
  const spill = (from: Polish[], to: Polish[]) => {
    if (from.length <= capacity) return;
    from.sort(keepPriority);
    while (from.length > capacity && to.length < capacity) to.push(from.pop()!);
  };
  spill(tops, bases);
  spill(bases, tops);

  // --- nadmiar -> luzem ---
  const loose: Polish[] = [];
  const trim = (list: Polish[]) => {
    if (list.length <= capacity) return list;
    list.sort(keepPriority);
    loose.push(...list.slice(capacity));
    return list.slice(0, capacity);
  };

  const groups: Polish[][] = [
    trim(tops).sort((a, b) => Number(a.type !== "top") - Number(b.type !== "top") || textCmp(a, b)),
    trim(bases).sort((a, b) => Number(a.type !== "base") - Number(b.type !== "base") || textCmp(a, b)),
    trim(warm).sort((a, b) => cmpKeys(colorKey(a, "warm"), colorKey(b, "warm")) || textCmp(a, b)),
    trim(cool).sort((a, b) => cmpKeys(colorKey(a, "cool"), colorKey(b, "cool")) || textCmp(a, b)),
  ];

  const where = new Map<string, SlotRef>();
  const layers: LayerView[] = groups.map((list, layer) => {
    const slots: (Polish | null)[] = Array(capacity).fill(null);
    list.forEach((p, index) => {
      slots[index] = p;
      where.set(p.id, { layer, index });
    });
    return { index: layer, name: settings.layerNames[layer], capacity, slots };
  });

  return { layers, loose, where };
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
): OrganizerResult & { unplaced: Polish[] } {
  const capacity = settings.rows * settings.cols;
  const byId = new Map(polishes.map((p) => [p.id, p]));
  const layers: LayerView[] = [0, 1, 2, 3].map((index) => ({
    index,
    name: settings.layerNames[index],
    capacity,
    slots: Array(capacity).fill(null),
  }));
  const where = new Map<string, SlotRef>();
  const placed = new Set<string>();
  for (const [id, ref] of Object.entries(saved.slots)) {
    const p = byId.get(id);
    if (!p) continue;
    if (ref.layer < 0) continue; // luzem
    if (ref.layer > 3 || ref.index >= capacity || layers[ref.layer].slots[ref.index]) continue;
    layers[ref.layer].slots[ref.index] = p;
    where.set(id, ref);
    placed.add(id);
  }
  const loose = polishes.filter((p) => saved.slots[p.id]?.layer === -1);
  const unplaced = polishes.filter((p) => !placed.has(p.id) && !saved.slots[p.id]);
  return { layers, loose, where, unplaced };
}

/** Zapisuje wynik algorytmu jako "ułożony" układ */
export function toSavedLayout(result: OrganizerResult, savedAt: number): SavedLayout {
  const slots: Record<string, SlotRef> = {};
  result.where.forEach((ref, id) => (slots[id] = ref));
  for (const p of result.loose) slots[p.id] = { layer: -1, index: 0 };
  return { savedAt, slots };
}

/** Wstawia nowe lakiery w wolne miejsca właściwych warstw zapisanego układu (bez przestawiania reszty) */
export function placeNewIntoSaved(
  polishes: Polish[],
  saved: SavedLayout,
  settings: Settings,
): SavedLayout {
  const view = layoutFromSaved(polishes, saved, settings);
  const slots = { ...saved.slots };
  for (const p of view.unplaced) {
    const pref = preferredLayer(p);
    const order = pref >= 2 ? [pref, pref === 2 ? 3 : 2] : [pref, pref === 0 ? 1 : 0];
    let done = false;
    for (const layer of order) {
      const free = view.layers[layer].slots.findIndex((s) => s === null);
      if (free >= 0) {
        view.layers[layer].slots[free] = p;
        slots[p.id] = { layer, index: free };
        done = true;
        break;
      }
    }
    if (!done) slots[p.id] = { layer: -1, index: 0 };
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
