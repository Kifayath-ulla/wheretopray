"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { Place } from "@/lib/types";
import { LOCATION_FIX_MAX_AGE_MS } from "@/lib/geo";
import { pickNextJamaat } from "@/lib/jamaatPick";
import { qiblaBearing } from "@/lib/qibla";
import { EMPTY_FILTERS, EXPLORE_RADII, filterResults, matchesSearch, placesByDistance, type ExploreFilters } from "@/lib/exploreResults";
import { IconFilter, IconLocate, IconMap, IconSearch } from "./ui/Icons";
import { NearestJamaatCard, PlaceResults, Selected } from "./ExploreResults";
import ExploreFiltersSheet from "./ExploreFiltersSheet";

// Mount only when visible, not in a CSS-hidden mobile/desktop tree.
const PlaceMap = dynamic(() => import("./PlaceMap"), { ssr: false, loading: () => <p className="p-4 text-ink-2" role="status">Loading map...</p> });
type Loc = { lat: number; lng: number; label: string; acc?: number; approx?: boolean; t?: number };
type LoadState = "ready" | "loading" | "error";

export default function Explorer({ places: initial, center, city, openMap, loadFailed = false }: { places: Place[]; center: [number, number]; city: string; openMap: boolean; loadFailed?: boolean }) {
  const [places, setPlaces] = useState(initial);
  const [scopePlaces, setScopePlaces] = useState<Place[] | null>(null);
  const [q, setQ] = useState("");
  const [textQuery, setTextQuery] = useState("");
  const dq = useDeferredValue(textQuery);
  const [filters, setFilters] = useState<ExploreFilters>(EMPTY_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [me, setMe] = useState<Loc | null>(null);
  const [radius, setRadius] = useState<number>(2);
  const [locMsg, setLocMsg] = useState("");
  const [locating, setLocating] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [dataState, setDataState] = useState<LoadState>(loadFailed ? "error" : "ready");
  const [retry, setRetry] = useState(0);
  const [mapShown, setMapShown] = useState(openMap);
  const [desktop, setDesktop] = useState(false);
  const [selSlug, setSelSlug] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const searchRequest = useRef<AbortController | null>(null);
  const stopLocation = useRef<() => void>(() => {});
  const scroller = useRef<HTMLDivElement>(null);
  const bboxTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bboxRequest = useRef<AbortController | null>(null);
  const [mapError, setMapError] = useState(false);
  const lastBounds = useRef<{ bounds: [number, number, number, number]; zoom: number } | null>(null);

  const merge = useCallback((more: Place[]) => {
    setPlaces((current) => {
      const records = new Map(current.map((p) => [p.id, p]));
      for (const p of more) records.set(p.id, p);
      return [...records.values()].slice(-6000);
    });
  }, []);

  useEffect(() => {
    document.documentElement.classList.add("app-lock");
    const media = matchMedia("(min-width: 768px)");
    const resize = () => { setDesktop(media.matches); setMapShown(media.matches || openMap); };
    resize();
    media.addEventListener("change", resize);
    if (!openMap) {
      try {
        const saved = JSON.parse(sessionStorage.getItem("wtp-loc") || "null") as Loc | null;
        // Old IP guesses must not be restored as real locations.
        if (saved && !saved.approx && Number.isFinite(saved.lat) && Number.isFinite(saved.lng) && (saved.acc == null || (saved.t && Date.now() - saved.t < LOCATION_FIX_MAX_AGE_MS))) setMe(saved);
      } catch {}
    }
    const clock = setInterval(() => setNow(new Date()), 60_000);
    return () => {
      document.documentElement.classList.remove("app-lock");
      media.removeEventListener("change", resize);
      clearInterval(clock); stopLocation.current(); searchRequest.current?.abort();
    };
  }, [openMap]);

  // Scope changes cancel old data requests; failures never masquerade as an empty area.
  useEffect(() => {
    if (!me && !loadFailed && !retry) { setDataState("ready"); return; }
    const request = new AbortController();
    setDataState("loading");
    const query = me ? `lat=${me.lat}&lng=${me.lng}&radius_km=10` : `city=${encodeURIComponent(city)}`;
    fetch(`/api/places?${query}`, { signal: request.signal })
      .then(async (r) => { if (!r.ok) throw new Error("Places unavailable"); const data = await r.json(); if (!Array.isArray(data)) throw new Error("Invalid places"); return data as Place[]; })
      .then((more) => { if (!request.signal.aborted) { if (me) setScopePlaces(more); else setPlaces(more); setDataState("ready"); } })
      .catch(() => { if (!request.signal.aborted) setDataState("error"); });
    return () => request.abort();
  }, [me, city, retry, merge, loadFailed]);

  function setLoc(location: Loc | null) {
    setMe(location); setScopePlaces(null); setRadius(2); setSelSlug(null);
    if (location?.lat !== me?.lat || location?.lng !== me?.lng) {
      setFilters((current) => ({ ...current, area: "" }));
    }
    if (location) setDataState("loading");
    try { if (location) sessionStorage.setItem("wtp-loc", JSON.stringify(location)); else sessionStorage.removeItem("wtp-loc"); } catch {}
  }

  const onMoveEnd = useCallback((bounds: [number, number, number, number], zoom: number) => {
    if (me || zoom < 8) return;
    lastBounds.current = { bounds, zoom };
    if (bboxTimer.current) clearTimeout(bboxTimer.current);
    bboxRequest.current?.abort();
    bboxTimer.current = setTimeout(async () => {
      const request = new AbortController();
      bboxRequest.current = request;
      try {
        const r = await fetch(`/api/places?bbox=${bounds.map((x) => x.toFixed(3)).join(",")}`, { signal: request.signal });
        if (!r.ok) throw new Error("Map area unavailable");
        const more = await r.json();
        if (!request.signal.aborted) { merge(more); setMapError(false); }
      } catch { if (!request.signal.aborted) setMapError(true); }
    }, 350);
  }, [me, merge]);
  useEffect(() => () => { if (bboxTimer.current) clearTimeout(bboxTimer.current); bboxRequest.current?.abort(); }, [onMoveEnd, mapShown]);

  const nearby = useMemo(() => placesByDistance(me ? scopePlaces ?? places : places, me), [places, scopePlaces, me]);
  const filtered = useMemo(() => filterResults(nearby, dq, filters, me ? radius : undefined), [nearby, dq, filters, me, radius]);
  const selected = filtered.find((p) => p.slug === selSlug) ?? null;
  const jamaat = useMemo(() => me ? pickNextJamaat(filtered, now) : null, [me, filtered, now]);
  const areas = useMemo(() => [...new Set(nearby.map((p) => p.area).filter(Boolean) as string[])].sort(), [nearby]);
  const activeCount = filters.types.length + Number(!!filters.area) + ["women", "wudu", "parking", "wheelchair", "jamaat"].filter((key) => filters[key as keyof ExploreFilters] === true).length;
  const resultKey = JSON.stringify([dq, filters, me, radius]);
  useEffect(() => { scroller.current?.scrollTo(0, 0); }, [resultKey]);

  function cancelSearch() { searchRequest.current?.abort(); setSearching(false); setSearchError(false); }
  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    const term = q.trim();
    if (!term) return;
    cancelSearch(); stopLocation.current(); setLocating(false);
    if (!/^\d{6}$/.test(term) && nearby.some((p) => matchesSearch(p, term))) { setTextQuery(term); setLocMsg(""); return; }
    const request = new AbortController();
    searchRequest.current = request;
    setSearching(true); setLocMsg("Looking up the area...");
    const timeout = setTimeout(() => request.abort("timeout"), 12_000);
    try {
      const params = /^\d{6}$/.test(term) ? `postalcode=${term}&country=India` : `q=${encodeURIComponent(term)}&countrycodes=in`;
      const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&${params}`, { headers: { "Accept-Language": "en" }, signal: request.signal });
      if (!response.ok) throw new Error("Lookup unavailable");
      const [hit] = await response.json() as { lat: string; lon: string; display_name: string }[];
      if (request.signal.aborted) return;
      if (!hit) { setLocMsg(`No area found for "${term}". Try another area, landmark or 6-digit pincode.`); return; }
      if (!Number.isFinite(+hit.lat) || !Number.isFinite(+hit.lon)) throw new Error("Invalid location");
      setTextQuery(""); setLoc({ lat: +hit.lat, lng: +hit.lon, label: hit.display_name.split(",").slice(0, 2).join(",") }); setLocMsg("");
    } catch {
      if (!request.signal.aborted || request.signal.reason === "timeout") { setSearchError(true); setLocMsg("Couldn't look up this area. Check your connection and retry."); }
    } finally {
      clearTimeout(timeout);
      if (searchRequest.current === request) setSearching(false);
    }
  }

  function nearMe() {
    cancelSearch(); stopLocation.current(); setLocating(true); setLocMsg("Finding you...");
    const fail = (message: string) => { setLocating(false); setLocMsg(message); };
    if (!("geolocation" in navigator)) { fail("Location is off or unavailable. Pick an area or allow location in your browser."); return; }
    let best: GeolocationPosition | null = null, done = false;
    let watch: number | null = null;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const finish = () => { done = true; if (watch != null) navigator.geolocation.clearWatch(watch); clearTimeout(timeout); setLocating(false); };
    stopLocation.current = finish;
    watch = navigator.geolocation.watchPosition((p) => {
      if (done) return;
      if (!best || p.coords.accuracy < best.coords.accuracy) {
        best = p;
        const acc = Math.round(p.coords.accuracy);
        setQ(""); setTextQuery(""); setLoc({ lat: p.coords.latitude, lng: p.coords.longitude, acc, t: Date.now(), label: `your location (±${acc} m)` });
        setLocMsg(acc > 100 ? `Your browser reports ±${acc} m. Allow Precise Location and retry for a better fix.` : "");
      }
      if (p.coords.accuracy <= 25) finish();
    }, (error) => {
      if (done) return;
      finish();
      if (best) return;
      fail(error.code === 1 ? "Location is off. Pick an area or allow location in your browser."
        : error.code === 3 ? "Location timed out. Retry Use my location or search an area."
          : "Couldn't get your location. Retry Use my location or search an area.");
    }, { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 });
    if (!done) timeout = setTimeout(() => { finish(); if (!best) fail("Location timed out. Retry Use my location or search an area."); }, 20_000);
  }

  const nextRadius = EXPLORE_RADII.find((r) => r > radius);
  const emptyMessage = dataState !== "ready" ? null : !nearby.length
    ? "No data here yet. Help us add places here."
    : !filtered.length ? dq || activeCount
      ? "No places match your search or filters. Try another name or clear filters."
      : `No listed places within ${radius} km. ${nextRadius ? "Show more to look farther away." : "Search another area to look farther away."}` : null;
  const map = <PlaceMap places={filtered} center={center} me={me ? [me.lat, me.lng] : null} meAcc={me?.acc} radiusKm={me ? radius : undefined} selected={selected} onSelect={setSelSlug} onMoveEnd={onMoveEnd} />;
  const radiusControl = me && dataState === "ready" && (nextRadius
    ? <button type="button" onClick={() => setRadius(nextRadius)} className="btn btn-secondary min-h-12 w-full text-sm">Show more - within {nextRadius} km</button>
    : <p className="text-center text-sm text-ink-2">Showing up to 10 km. Search another area to look farther.</p>);

  return (
    <main className="fixed inset-x-0 bottom-[var(--tabbar-h)] top-[var(--header-h)] flex min-h-0 bg-canvas">
      <aside aria-label="Places" className={`flex min-h-0 w-full flex-col ${mapShown ? "md:w-[440px] md:shrink-0 md:border-r md:border-hairline" : "mx-auto max-w-3xl"}`}>
        <div ref={scroller} className={`sheet-scroll min-h-0 flex-1 overflow-y-auto overscroll-y-contain ${mapShown && !desktop ? "flex flex-col" : ""}`} data-testid="results">
          <header className="px-4 pb-3 pt-5"><h1 className="text-2xl font-bold tracking-tight">Find a place to pray</h1><p className="mt-1 text-sm text-ink-2">One search for a name, area, pincode or landmark.</p></header>
          <div className="sticky top-0 z-20 space-y-2 border-b border-hairline bg-canvas/95 px-4 py-3 backdrop-blur-md">
            <form onSubmit={search} className="flex gap-2" role="search">
              <label className="relative min-w-0 flex-1"><IconSearch className="pointer-events-none absolute left-3 top-3.5 h-5 w-5 text-ink-3" /><input value={q} onChange={(e) => { cancelSearch(); stopLocation.current(); setLocating(false); setQ(e.target.value); setTextQuery(e.target.value); setLocMsg(""); }} aria-label="Search name, area, pincode or landmark" placeholder="Name, area, pincode, landmark" enterKeyHint="search" className="h-12 w-full pl-10 pr-2 text-base" /></label>
              <button type="submit" disabled={searching} className="btn btn-secondary min-h-12 px-3 text-sm">{searching ? "Searching..." : "Search"}</button>
            </form>
            <div className="flex items-center gap-2">
              <button type="button" onClick={nearMe} disabled={locating} className="btn btn-primary min-h-12 min-w-0 flex-1 px-3 text-sm"><IconLocate className="h-4 w-4" />{locating ? "Finding you..." : "Use my location"}</button>
              <button type="button" onClick={() => setFiltersOpen(true)} aria-haspopup="dialog" className="btn btn-secondary min-h-12 px-3 text-sm"><IconFilter className="h-4 w-4" />Filters{activeCount ? ` · ${activeCount}` : ""}</button>
              <button type="button" onClick={() => setMapShown((v) => !v)} aria-pressed={mapShown} className="btn btn-secondary min-h-12 px-3 text-sm"><IconMap className="h-4 w-4" />{mapShown ? "List" : "Map"}</button>
            </div>
            <div className="flex items-start justify-between gap-2 text-sm">
              <p className="min-w-0 text-ink-2">{me ? <>Near <b className="text-ink">{me.label}</b></> : <>Pick an area or allow location. Showing {city}.</>}</p>
              {(me || q) && <button type="button" className="min-h-11 shrink-0 font-semibold text-accent-text" onClick={() => { cancelSearch(); stopLocation.current(); setLocating(false); setLoc(null); setQ(""); setTextQuery(""); setLocMsg(""); }}>Clear search</button>}
            </div>
          </div>
          {locMsg && <div className="mx-4 mt-3 rounded-xl bg-warn-soft p-3 text-sm text-warn" role="status">{locMsg}{searchError && <button type="button" onClick={() => void search()} className="ml-2 min-h-11 font-semibold underline">Retry lookup</button>}</div>}
          <div className="flex items-center justify-between gap-2 px-4 py-3">
            <h2 className="sr-only">{me ? "Nearest to you" : `Places in ${city}`}</h2>
            <p className="eyebrow" role="status" data-testid="result-count">{dataState === "loading" ? "Loading places..." : dataState === "error" ? "Places could not be loaded" : `${filtered.length.toLocaleString("en-IN")} places${me ? ` within ${radius} km` : ""}`}</p>
            {me && <Link href="/qibla" prefetch={false} className="shrink-0 text-sm font-semibold text-accent-text">Qibla {qiblaBearing(me.lat, me.lng).toFixed(0)}°</Link>}
          </div>
          {dataState === "error" && <div role="alert" className="mx-4 mb-3 rounded-2xl bg-warn-soft p-4 text-sm text-warn">Couldn&apos;t load places. These results may be incomplete. <button type="button" onClick={() => setRetry((n) => n + 1)} className="min-h-11 font-semibold underline">Retry places</button></div>}
          {mapShown && !desktop ? <div className="relative min-h-[240px] flex-1" aria-label="Results map">{map}{selected && <div className="absolute inset-x-3 bottom-3"><Selected p={selected} onClose={() => setSelSlug(null)} /></div>}</div> :
            <div className="space-y-3 px-4 pb-6">
              {jamaat && dataState === "ready" && <NearestJamaatCard jamaat={jamaat} radius={radius} places={filtered} />}
              {emptyMessage && <div className="rounded-2xl border border-hairline bg-surface p-4 text-sm text-ink-2" data-testid="empty-results">{emptyMessage}{!nearby.length && <Link href="/submit" className="mt-2 block min-h-11 font-semibold text-accent-text">Add a place</Link>}</div>}
              <PlaceResults key={resultKey} items={filtered} now={now} />
              {radiusControl}
              <p className="pt-3 text-xs text-ink-3">© <a href="https://www.openstreetmap.org/copyright" className="underline">OpenStreetMap contributors</a> and other open data, plus community submissions. <Link href="/about" className="underline">Data credits</Link></p>
            </div>}
          {mapShown && !desktop && emptyMessage && <p className="p-4 text-sm text-ink-2">{emptyMessage}</p>}
          {mapShown && !desktop && radiusControl && <div className="p-4">{radiusControl}</div>}
        </div>
      </aside>
      {mapShown && desktop && <section className="relative min-w-0 flex-1" aria-label="Results map">{map}{selected && <div className="absolute inset-x-4 bottom-4 mx-auto max-w-md"><Selected p={selected} onClose={() => setSelSlug(null)} /></div>}</section>}
      {mapShown && mapError && <div role="alert" className="absolute bottom-4 right-4 z-20 max-w-xs rounded-2xl bg-surface p-4 text-sm shadow-float">Couldn&apos;t load this map area. Existing results are unchanged. <button type="button" className="min-h-11 font-semibold text-accent-text" onClick={() => { const last = lastBounds.current; if (last) onMoveEnd(last.bounds, last.zoom); }}>Retry map area</button></div>}
      <ExploreFiltersSheet open={filtersOpen} filters={filters} setFilters={setFilters} areas={areas} count={filtered.length} onClose={() => setFiltersOpen(false)} />
    </main>
  );
}
