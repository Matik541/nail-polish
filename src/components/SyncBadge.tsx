"use client";

import Link from "next/link";
import { useAutoSyncStatus } from "@/lib/auto-sync";

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
}

export function SyncBadge({ mobileOnlyAlert = false }: { mobileOnlyAlert?: boolean }) {
  const status = useAutoSyncStatus();

  if (status.state === "idle") return null;
  if (mobileOnlyAlert && status.state === "ok") return null;

  const baseCls = "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap";

  if (status.state === "syncing") {
    return (
      <span className={`${baseCls} bg-rose-50 text-rose-700`}>
        <span className="inline-block animate-spin">⟳</span> Synchronizacja…
      </span>
    );
  }

  if (status.state === "ok") {
    return (
      <span className={`${baseCls} bg-emerald-50 text-emerald-700`}>
        ✓ Zsynchronizowano{status.at ? ` ${formatTime(status.at)}` : ""}
      </span>
    );
  }

  if (status.state === "offline") {
    return (
      <span className={`${baseCls} bg-stone-100 text-stone-600`} title={status.message}>
        Offline
      </span>
    );
  }

  if (status.state === "unauthorized") {
    return (
      <Link href="/ustawienia" className={`${baseCls} bg-amber-100 text-amber-800 hover:bg-amber-200`}>
        🔒 Podaj hasło
      </Link>
    );
  }

  return (
    <span className={`${baseCls} bg-red-50 text-red-700`} title={status.message}>
      ⚠ Błąd synchronizacji
    </span>
  );
}
