import type { Metadata } from "next";
import Link from "next/link";
import GoogleDirections from "@/components/GoogleDirections";
import { repo, citySlug, type CityCount } from "@/lib/data";

export const revalidate = 60;
export const metadata: Metadata = { title: "Directory of mosques, dargahs and prayer rooms in India", description: "Browse mosques, dargahs, idgahs, musallas and prayer rooms by state and city across India." };
const PLACE_RESULT_LIMIT = 50;

export default async function Directory({ searchParams }: { searchParams: Promise<{ state?: string; q?: string | string[] }> }) {
  const sp = await searchParams;
  const search = (Array.isArray(sp.q) ? sp.q[0] : sp.q) ?? "";
  const query = search.trim().toLowerCase();
  const [allCities, placeMatches] = await Promise.all([
    repo.cities(),
    query ? repo.searchPlaceNames(query, PLACE_RESULT_LIMIT + 1, sp.state) : [],
  ]);
  const cities = allCities.filter((c) => c.city && c.city !== "Unknown");
  const byState = new Map<string, CityCount[]>();
  for (const c of cities) byState.set(c.state || "Other", [...(byState.get(c.state || "Other") ?? []), c]);
  const states = [...byState.entries()].map(([s, cs]) => ({ s, cs: cs.sort((a, b) => b.n - a.n), n: cs.reduce((x, c) => x + c.n, 0) })).sort((a, b) => b.n - a.n);
  const total = states.reduce((x, s) => x + s.n, 0);
  const selectedStates = sp.state ? states.filter(({ s }) => s === sp.state) : states;
  const searchResults = query ? selectedStates.flatMap(({ s, cs }) => {
    const matches = s.toLowerCase().includes(query) ? cs : cs.filter(({ city }) => city.toLowerCase().includes(query));
    return matches.length ? [{ s, cs: matches }] : [];
  }) : [];
  const cityGroups = query ? searchResults : sp.state ? selectedStates : [];
  const bengaluru = cities.find((c) => /bengaluru|bangalore/i.test(c.city));
  return (
    <main className="mx-auto max-w-4xl px-4 pb-10 pt-6">
      <h1 className="page-title">Directory</h1>
      <form action="/directory" className="mt-4">
        <label className="relative block">
          <span className="sr-only">Search directory</span>
          <input name="q" defaultValue={search} placeholder={`Search ${total.toLocaleString("en-IN")} places`} className="h-14 w-full rounded-2xl border border-hairline bg-surface px-4 text-base" />
        </label>
      </form>
      {bengaluru && (
        <Link href="/" className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-accent px-4 py-4 text-[var(--on-accent)]">
          <span>
            <span className="block text-base font-semibold">Near you: Bengaluru</span>
            <span className="block text-sm opacity-90">{bengaluru.n.toLocaleString("en-IN")} places listed</span>
          </span>
          <span className="inline-flex min-h-11 items-center rounded-full bg-black/20 px-3 text-sm font-semibold">Explore ›</span>
        </Link>
      )}
      <Link href="/contribute" className="mt-4 flex min-h-14 items-center justify-between rounded-2xl border border-hairline bg-surface px-4 text-base">
        <span><span className="block font-semibold">Help map your area</span><span className="block text-sm text-ink-2">Add places, share timings, or volunteer</span></span>
        <span className="font-semibold text-accent-text">Contribute ›</span>
      </Link>
      {query ? (
        <>
          <p className="mt-6 eyebrow">Search results</p>
          {!cityGroups.length && !placeMatches.length && <p className="mt-2 text-sm text-ink-2">No matching cities, states, or places.</p>}
        </>
      ) : (
        <>
          <p className="mt-6 eyebrow">All India</p>
          <ul className="mt-2 overflow-hidden rounded-2xl border border-hairline bg-surface">
            {selectedStates.map(({ s, n }) => (
              <li key={s} className="border-b border-hairline last:border-0">
                <Link href={`/directory?state=${encodeURIComponent(s)}`} className="flex min-h-14 items-center justify-between px-4 text-base font-medium">
                  <span>{s}</span>
                  <span className="font-semibold text-accent-text">{n.toLocaleString("en-IN")}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      {cityGroups.map(({ s, cs }) => (
        <section key={s} className="mt-6">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-semibold">{s}</h2>
            {!query && <Link href="/directory" className="text-sm font-semibold text-accent-text">All states</Link>}
          </div>
          <ul className="overflow-hidden rounded-2xl border border-hairline bg-surface">
            {cs.map((c) => (
              <li key={c.city} className="border-b border-hairline last:border-0">
                <Link href={`/city/${citySlug(c.city)}`} className="flex min-h-14 items-center justify-between px-4 text-base">
                  <span>{c.city}</span>
                  <span className="text-sm font-semibold text-accent-text">{c.n.toLocaleString("en-IN")}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {placeMatches.length > 0 && (
        <section className="mt-6">
          <h2 className="text-lg font-semibold">Matching places</h2>
          <p className="mb-2 text-sm text-ink-2">
            {placeMatches.length > PLACE_RESULT_LIMIT
              ? `Showing first ${PLACE_RESULT_LIMIT} matching places.`
              : `${placeMatches.length} matching ${placeMatches.length === 1 ? "place" : "places"}.`}
          </p>
          <ul className="overflow-hidden rounded-2xl border border-hairline bg-surface">
            {placeMatches.slice(0, PLACE_RESULT_LIMIT).map((place) => (
              <li key={place.slug} className="flex flex-wrap items-center justify-between gap-x-4 border-b border-hairline px-4 last:border-0">
                <Link href={`/place/${encodeURIComponent(place.slug)}`} className="flex min-h-14 flex-col justify-center py-2 text-base">
                  <span>{place.name}</span>
                  {place.name_local && place.name_local !== place.name && <span className="text-sm text-ink-2">{place.name_local}</span>}
                  {place.city && place.city !== "Unknown" && <span className="text-sm text-ink-2">{place.city}</span>}
                </Link>
                <GoogleDirections place={place} className="inline-flex min-h-11 items-center text-sm font-medium text-accent-text hover:underline" />
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="mt-4 text-sm text-ink-2" data-testid="total">{total.toLocaleString("en-IN")} places in {cities.length.toLocaleString("en-IN")} cities across {states.length} states and territories.</p>
    </main>
  );
}
