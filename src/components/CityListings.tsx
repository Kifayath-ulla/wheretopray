"use client";
import Link from "next/link";
import { useDeferredValue, useId, useMemo, useState } from "react";
import GoogleDirections from "./GoogleDirections";
import { cityAreas, type CityListing } from "@/lib/cityListings";

const areaId = (area: string) => `area-${encodeURIComponent(area)}`;

export default function CityListings({ places }: { places: CityListing[] }) {
  const [query, setQuery] = useState("");
  const searchId = useId();
  const deferredQuery = useDeferredValue(query);
  const areas = useMemo(() => cityAreas(places, deferredQuery), [places, deferredQuery]);

  return (
    <div className="mt-6 space-y-6">
      <div>
        <label htmlFor={searchId} className="block text-sm font-medium text-ink-2">Search places in this city</label>
        <input id={searchId} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, area or address" className="mt-1 h-11 w-full px-3" />
      </div>
      {!areas.length && <p role="status" className="text-sm text-ink-2">{places.length ? "No places match your search." : "No places are listed yet."}</p>}
      {!!areas.length && (
        <nav aria-label="Jump to an area" className="rounded-xl border border-hairline bg-surface p-4">
          <p className="text-sm font-semibold">Jump to an area</p>
          <ul className="mt-1 flex flex-wrap gap-x-4">
            {areas.map(([area]) => <li key={area}><a href={`#${encodeURIComponent(areaId(area))}`} className="inline-flex min-h-11 items-center text-sm text-accent-text hover:underline">{area}</a></li>)}
          </ul>
        </nav>
      )}
      {areas.map(([area, listings]) => (
        <section key={area} id={areaId(area)} className="scroll-mt-[calc(var(--header-h)+1rem)]">
          <h2 className="font-semibold">{area} <span className="text-sm text-ink-3">({listings.length})</span></h2>
          <ul className="mt-1 grid gap-1 sm:grid-cols-2">
            {listings.map((place) => (
              <li key={place.id}>
                <Link href={`/place/${place.slug}`} className="text-sm text-accent-text hover:underline">{place.name}</Link> <span className="text-xs capitalize text-ink-3">{place.type.replace("_", " ")}</span>
                <GoogleDirections place={place} className="flex min-h-11 w-fit items-center text-sm font-medium text-accent-text hover:underline" />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
