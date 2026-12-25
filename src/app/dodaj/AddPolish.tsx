"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { PolishForm } from "@/components/PolishForm";
import { polishQuantity, type Polish } from "@/lib/types";

export function AddPolish() {
  const searchParams = useSearchParams();
  const initialBarcode = searchParams.get("barcode") ?? undefined;
  const [last, setLast] = useState<Polish[]>([]);
  const [defaults, setDefaults] = useState<Partial<Polish>>(() => (initialBarcode ? { barcode: initialBarcode } : {}));
  const [formKey, setFormKey] = useState(0);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">Dodaj lakier</h1>
      {last.length > 0 && (
        <div className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          ✅ Zapisano {last.length} w tej sesji. Ostatni:{" "}
          <b>
            {last[0].name}
            {polishQuantity(last[0]) > 1 ? ` (${polishQuantity(last[0])} szt.)` : ""}
          </b>
          <Link href="/" className="ml-2 underline">
            Zobacz kolekcję
          </Link>
        </div>
      )}
      <div className="rounded-3xl border border-rose-100 bg-white p-4 shadow-sm md:p-6">
        <PolishForm
          key={formKey}
          defaults={defaults}
          onSaved={(p, addAnother) => {
            setLast((l) => [p, ...l]);
            setDefaults({ type: p.type, brand: p.brand });
            if (!addAnother) setFormKey((k) => k + 1);
          }}
        />
      </div>
    </div>
  );
}
