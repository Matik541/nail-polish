"use client";

import { useEffect, useRef, useState } from "react";
import { requestSync } from "@/lib/auto-sync";
import { createBackup, downloadBlob, readBackup } from "@/lib/backup";
import { mergeMany, replaceAll, saveLayout, saveSettings, useStore } from "@/lib/store";
import {
  fetchServerStatus,
  getSyncToken,
  pullFromServer,
  pushToServer,
  setSyncToken,
  syncWithServer,
  type ServerStatus,
} from "@/lib/sync";
import { normalizeSettings, type Settings } from "@/lib/types";

const inputCls = "w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-base outline-none focus:border-rose-400";

export function SettingsView() {
  const { loaded, settings, polishes, layout, deleted, settingsUpdatedAt, layoutUpdatedAt, lastSyncAt } = useStore();
  const [draft, setDraft] = useState<Settings>(settings);
  const [msg, setMsg] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null);
  const [usage, setUsage] = useState<string>();
  const [persisted, setPersisted] = useState<boolean>();
  const fileRef = useRef<HTMLInputElement>(null);
  const tokenRef = useRef<HTMLInputElement>(null);
  const importMode = useRef<"merge" | "replace">("merge");

  const [prevSettings, setPrevSettings] = useState(settings);
  if (prevSettings !== settings) {
    setPrevSettings(settings);
    setDraft(settings);
  }
  useEffect(() => {
    if (tokenRef.current) {
      tokenRef.current.value = getSyncToken();
    }
  }, []);
  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => setUsage(`${((e.usage ?? 0) / 1024 / 1024).toFixed(1)} MB`));
    navigator.storage?.persisted?.().then(setPersisted);
  }, [polishes.length]);
  useEffect(() => {
    let cancelled = false;
    fetchServerStatus().then((status) => {
      if (!cancelled) setServerStatus(status);
    });
    return () => {
      cancelled = true;
    };
  }, [lastSyncAt]);

  if (!loaded) return <p className="py-20 text-center text-stone-400">Wczytywanie…</p>;

  const syncInput = { polishes, settings, settingsUpdatedAt, layout, layoutUpdatedAt, deleted };
  const canSync = !!serverStatus && serverStatus.online && !serverStatus.unauthorized;
  const serverHasData = canSync && serverStatus.exists;

  async function refreshStatus() {
    setServerStatus(await fetchServerStatus());
  }

  async function handleSaveToken() {
    const value = tokenRef.current?.value.trim() ?? "";
    setSyncToken(value);
    await refreshStatus();
    void requestSync("manual");
    setMsg(value ? "✅ Zapisano hasło synchronizacji." : "Wyczyszczono hasło synchronizacji.");
  }

  async function handleSync() {
    setBusy(true);
    setProgress("Łączenie z serwerem…");
    try {
      const { stats, photosUploaded, photosDownloaded } = await syncWithServer(syncInput, setProgress);
      await refreshStatus();
      const sent = stats.addedToServer + stats.updatedOnServer;
      const received = stats.addedToClient + stats.updatedOnClient;
      setMsg(
        `✅ Zsynchronizowano (wysłano: ${sent}, pobrano: ${received}${stats.deleted ? `, usunięto: ${stats.deleted}` : ""}, zdjęcia ↑${photosUploaded} ↓${photosDownloaded}).`,
      );
    } catch (e) {
      setMsg("❌ " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setProgress(null);
      setBusy(false);
    }
  }

  async function handlePush() {
    if (serverHasData) {
      if (!confirm("Nadpisać dane na serwerze danymi z tego urządzenia?")) return;
    }
    setBusy(true);
    setProgress("Wysyłanie danych na serwer…");
    try {
      const { polishesCount, photosUploaded } = await pushToServer(syncInput, setProgress);
      await refreshStatus();
      setMsg(`✅ Zrzucono na serwer: ${polishesCount} lakierów, ${photosUploaded} zdjęć.`);
    } catch (e) {
      setMsg("❌ " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setProgress(null);
      setBusy(false);
    }
  }

  async function handlePull() {
    if (!confirm("Zastąpić lokalne dane kopią z serwera?")) return;
    setBusy(true);
    setProgress("Pobieranie danych z serwera…");
    try {
      const { polishesCount, photosDownloaded } = await pullFromServer(polishes, setProgress);
      await refreshStatus();
      setMsg(`✅ Pobrano z serwera: ${polishesCount} lakierów, ${photosDownloaded} zdjęć.`);
    } catch (e) {
      setMsg("❌ " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setProgress(null);
      setBusy(false);
    }
  }

  const fmtDate = (ts: number) =>
    new Date(ts).toLocaleString("pl-PL", { dateStyle: "short", timeStyle: "short" });

  const gridChanged = draft.rows !== settings.rows || draft.cols !== settings.cols;

  async function exportData() {
    setBusy(true);
    try {
      const blob = await createBackup(polishes, settings, layout);
      const date = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, `lakiery-kopia-${date}.json`);
      setMsg(`✅ Wyeksportowano ${polishes.length} lakierów.`);
    } finally {
      setBusy(false);
    }
  }

  async function importData(file: File | undefined, mode: "merge" | "replace") {
    if (!file) return;
    setBusy(true);
    try {
      const data = await readBackup(file);
      if (mode === "replace") {
        await replaceAll(data.polishes);
        if (data.settings) saveSettings(normalizeSettings(data.settings));
        saveLayout(data.layout ?? null);
      } else {
        await mergeMany(data.polishes);
      }
      setMsg(`✅ Zaimportowano ${data.polishes.length} lakierów.`);
    } catch (e) {
      setMsg("❌ " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-2xl font-semibold">Ustawienia</h1>
      {msg && <p className="rounded-xl bg-stone-100 px-4 py-3 text-sm">{msg}</p>}

      <section className="card space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Synchronizacja z serwerem</h2>
          <button
            type="button"
            disabled={busy}
            onClick={refreshStatus}
            className="rounded-lg px-2.5 py-1 text-xs font-medium text-stone-600 hover:bg-stone-100 disabled:opacity-50"
          >
            ↻ Odśwież
          </button>
        </div>
        <div className="space-y-1 text-sm text-stone-600">
          {!serverStatus && <p>Sprawdzanie połączenia z serwerem…</p>}
          {serverStatus && !serverStatus.online && <p>🔴 Brak połączenia z serwerem (tryb offline)</p>}
          {serverStatus?.online && serverStatus.unauthorized && (
            <p className="text-amber-800">🔒 Serwer wymaga hasła synchronizacji – wpisz je poniżej.</p>
          )}
          {canSync && serverStatus.exists && (
            <p>
              🟢 Serwer dostępny
              {serverStatus.storage ? ` (${serverStatus.storage === "postgres" ? "baza w chmurze" : "folder data/"})` : ""}
              {" · "}na serwerze: <b>{serverStatus.count}</b> lakierów
              {serverStatus.updatedAt ? ` (zapis: ${fmtDate(serverStatus.updatedAt)})` : ""}
            </p>
          )}
          {canSync && !serverStatus.exists && (
            <p>
              🟢 Serwer dostępny
              {serverStatus.storage ? ` (${serverStatus.storage === "postgres" ? "baza w chmurze" : "folder data/"})` : ""}
              {" · "}brak danych na serwerze
            </p>
          )}
          {lastSyncAt && <p className="text-xs text-stone-500">Ostatnia synchronizacja: {fmtDate(lastSyncAt)}</p>}
        </div>
        <div className="space-y-1.5">
          <label className="label" htmlFor="sync-token-input">
            Hasło synchronizacji
          </label>
          <div className="flex gap-2">
            <input
              id="sync-token-input"
              ref={tokenRef}
              type="password"
              autoComplete="off"
              placeholder="Wpisz hasło (SYNC_TOKEN)"
              className={inputCls}
            />
            <button type="button" className="btn-secondary shrink-0" disabled={busy} onClick={handleSaveToken}>
              Zapisz hasło
            </button>
          </div>
        </div>
        {progress && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">⏳ {progress}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={busy || !canSync} onClick={handleSync}>
            🔄 Synchronizuj
          </button>
          <button className="btn-secondary" disabled={busy || !canSync} onClick={handlePush}>
            ⬆️ Zrzuć na serwer
          </button>
          <button className="btn-secondary" disabled={busy || !serverHasData} onClick={handlePull}>
            ⬇️ Pobierz z serwera
          </button>
        </div>
        <p className="text-xs text-stone-500">
          Synchronizacja działa automatycznie: przy każdym otwarciu aplikacji, po odzyskaniu internetu, po powrocie do karty
          i kilka sekund po każdej zmianie. Przyciski poniżej pozwalają ją wymusić.
        </p>
      </section>

      <section className="card space-y-4">
        <h2 className="font-semibold">Organizer</h2>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="label">Otwory w rzędzie (kolumny)</label>
            <input type="number" min={1} max={20} className={inputCls} value={draft.cols} onChange={(e) => setDraft({ ...draft, cols: Math.max(1, +e.target.value || 1) })} />
          </div>
          <div className="space-y-1.5">
            <label className="label">Rzędy</label>
            <input type="number" min={1} max={20} className={inputCls} value={draft.rows} onChange={(e) => setDraft({ ...draft, rows: Math.max(1, +e.target.value || 1) })} />
          </div>
        </div>
        <p className="text-sm text-stone-500">
          = {draft.rows * draft.cols} miejsc na warstwę, {draft.rows * draft.cols * 4} łącznie.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {draft.layerNames.map((n, i) => (
            <div key={i} className="space-y-1.5">
              <label className="label">Warstwa {i + 1}</label>
              <input
                className={inputCls}
                value={n}
                onChange={(e) => {
                  const layerNames = [...draft.layerNames] as Settings["layerNames"];
                  layerNames[i] = e.target.value;
                  setDraft({ ...draft, layerNames });
                }}
              />
            </div>
          ))}
        </div>
        <p className="text-xs text-stone-500">
          Warstwy 3 i 4 tworzą jedną ciągłą paletę kolorów – gradient przechodzi z warstwy 3 prosto do warstwy 4.
        </p>
        {gridChanged && layout && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Zmiana siatki usunie zapisany układ (trzeba będzie ułożyć od nowa).</p>}
        <div className="flex flex-wrap gap-2">
          <button
            className="btn-primary"
            onClick={() => {
              saveSettings(draft);
              if (gridChanged) saveLayout(null);
              setMsg("✅ Zapisano ustawienia.");
            }}
          >
            Zapisz
          </button>
          {layout && (
            <button className="btn-secondary" onClick={() => confirm("Usunąć zapisany układ organizera?") && saveLayout(null)}>
              Wyczyść zapisany układ
            </button>
          )}
        </div>
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Kopia zapasowa</h2>
        <p className="text-sm text-stone-500">
          Dane są zapisane w tej przeglądarce na tym urządzeniu ({polishes.length} lakierów{usage ? `, ${usage}` : ""}
          {persisted === true ? ", pamięć trwała ✅" : ""}). Rób co jakiś czas kopię – plik możesz też wczytać na innym urządzeniu (np. PC → telefon).
        </p>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={busy || !polishes.length} onClick={exportData}>
            ⬇️ Eksportuj kopię
          </button>
          <button
            className="btn-secondary"
            disabled={busy}
            onClick={() => {
              importMode.current = "merge";
              fileRef.current?.click();
            }}
          >
            ⬆️ Importuj (dołącz)
          </button>
          <button
            className="btn-secondary"
            disabled={busy}
            onClick={() => {
              if (!confirm("Import zastąpi WSZYSTKIE obecne dane. Kontynuować?")) return;
              importMode.current = "replace";
              fileRef.current?.click();
            }}
          >
            Importuj (zastąp)
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            importData(e.target.files?.[0], importMode.current);
            e.target.value = "";
          }}
        />
      </section>

      <section className="card space-y-2 text-sm text-stone-600">
        <h2 className="font-semibold text-stone-900">Aplikacja na telefonie</h2>
        <p>
          Otwórz stronę w telefonie i wybierz <b>„Dodaj do ekranu głównego”</b> (Chrome: menu ⋮, Safari: ikona udostępniania). Aplikacja uruchomi się jak zwykła apka.
        </p>
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold text-red-700">Strefa niebezpieczna</h2>
        <button
          className="rounded-xl border border-red-200 px-4 py-2.5 font-medium text-red-600 hover:bg-red-50"
          onClick={async () => {
            if (confirm("Usunąć WSZYSTKIE lakiery? Tej operacji nie można cofnąć.") && confirm("Na pewno? Zrób najpierw kopię!")) {
              await replaceAll([]);
              saveLayout(null);
              setMsg("Usunięto wszystkie dane.");
            }
          }}
        >
          Usuń wszystkie dane
        </button>
      </section>
    </div>
  );
}
