"use client";

import { useId, useState } from "react";
import { fmtDistance } from "@/lib/typeStyle";
import type { Place } from "@/lib/types";
import { IconChevron } from "./ui/Icons";

export default function JamaatTimingPicker({ places }: { places: (Place & { _d?: number })[] }) {
  const id = useId();
  const [slug, setSlug] = useState("");
  const selected = places.find((p) => p.slug === slug);

  return (
    <details className="group mt-1">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-1 font-semibold text-accent-text [&::-webkit-details-marker]:hidden">
        Add or confirm timing <IconChevron className="h-4 w-4 group-open:rotate-90" />
      </summary>
      {places.length > 0 ? (
        <div className="space-y-2">
          <label htmlFor={id} className="block text-sm font-medium text-ink-2">Choose a nearby place</label>
          <select id={id} className="h-12 w-full px-3 text-base" value={selected?.slug ?? ""} onChange={(e) => setSlug(e.target.value)}>
            <option value="" disabled>Select a place</option>
            {places.map((p) => (
              <option key={p.id} value={p.slug}>{[p.name, p.area, p._d != null ? fmtDistance(p._d) : null].filter(Boolean).join(" · ")}</option>
            ))}
          </select>
          {selected && (
            <a href={`/place/${selected.slug}#jamaat-timings`} className="btn btn-primary min-h-12 w-full text-sm">
              Open timing form
            </a>
          )}
        </div>
      ) : (
        <p className="text-sm text-ink-2">No nearby places match. Try a bigger radius or clear your search and filters.</p>
      )}
    </details>
  );
}
