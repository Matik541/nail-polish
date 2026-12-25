import type { Metadata } from "next";
import { Suspense } from "react";
import { AddPolish } from "./AddPolish";

export const metadata: Metadata = { title: "Dodaj lakier" };

export default function Page() {
  return (
    <Suspense fallback={<p className="py-20 text-center text-stone-400">Wczytywanie…</p>}>
      <AddPolish />
    </Suspense>
  );
}
