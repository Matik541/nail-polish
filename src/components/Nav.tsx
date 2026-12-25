"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SyncBadge } from "./SyncBadge";

const ITEMS = [
  { href: "/", label: "Kolekcja", icon: "M4 6h16M4 12h16M4 18h10" },
  { href: "/dodaj", label: "Dodaj", icon: "M12 5v14M5 12h14" },
  { href: "/organizer", label: "Organizer", icon: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" },
  { href: "/ustawienia", label: "Ustawienia", icon: "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" },
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

export function Nav() {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <>
      {/* Desktop */}
      <header className="sticky top-0 z-30 hidden border-b border-rose-100 bg-white/90 backdrop-blur md:block">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-3">
          <Link href="/" className="flex items-center gap-2 text-lg font-semibold text-rose-700">
            <span className="text-2xl">💅</span> Lakiery
          </Link>
          <nav className="flex gap-1">
            {ITEMS.map((it) => (
              <Link
                key={it.href}
                href={it.href}
                className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                  isActive(it.href) ? "bg-rose-600 text-white" : "text-stone-600 hover:bg-rose-50"
                }`}
              >
                {it.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto">
            <SyncBadge />
          </div>
        </div>
      </header>

      {/* Telefon: wskaźnik synchronizacji tylko w ważnych stanach */}
      <div className="pointer-events-none fixed right-3 top-[calc(env(safe-area-inset-top)+0.5rem)] z-40 md:hidden">
        <div className="pointer-events-auto shadow-sm">
          <SyncBadge mobileOnlyAlert />
        </div>
      </div>

      {/* Telefon */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-rose-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <div className="grid grid-cols-4">
          {ITEMS.map((it) => (
            <Link
              key={it.href}
              href={it.href}
              className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${
                isActive(it.href) ? "text-rose-600" : "text-stone-500"
              }`}
            >
              {it.href === "/dodaj" ? (
                <span className={`-mt-5 grid h-12 w-12 place-items-center rounded-full text-white shadow-lg ${isActive(it.href) ? "bg-rose-700" : "bg-rose-600"}`}>
                  <Icon d={it.icon} />
                </span>
              ) : (
                <Icon d={it.icon} />
              )}
              {it.label}
            </Link>
          ))}
        </div>
      </nav>
    </>
  );
}
