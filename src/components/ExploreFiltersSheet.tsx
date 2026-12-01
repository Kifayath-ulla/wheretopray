"use client";
import { useEffect, useRef } from "react";
import { EMPTY_FILTERS, type ExploreFilters } from "@/lib/exploreResults";
import { PLACE_TYPES } from "@/lib/types";
import { TYPE_COLOR, TYPE_LABEL } from "@/lib/typeStyle";

const FACILITIES = [["women", "Women's area"], ["wudu", "Wudu"], ["parking", "Parking"], ["wheelchair", "Wheelchair"], ["jamaat", "Has jamaat times"]] as const;

export default function ExploreFiltersSheet({ open, filters, setFilters, areas, count, onClose }: { open: boolean; filters: ExploreFilters; setFilters: (filters: ExploreFilters) => void; areas: string[]; count: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (open && !el?.open) el?.showModal();
    else if (!open && el?.open) el.close();
  }, [open]);
  return <dialog ref={dialog} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} aria-labelledby="filters-title" className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-3xl border border-hairline bg-surface p-5 text-ink backdrop:bg-black/40 md:inset-0 md:m-auto md:max-w-lg md:rounded-3xl">
    <div className="flex items-center justify-between"><h2 id="filters-title" className="text-xl font-semibold">Filters</h2><button type="button" onClick={onClose} className="min-h-12 px-3 font-semibold text-accent-text">Done</button></div>
    <fieldset className="mt-4"><legend className="mb-2 text-sm font-semibold">Place type</legend><div className="flex flex-wrap gap-2">{PLACE_TYPES.map((t) => <button key={t.value} type="button" aria-pressed={filters.types.includes(t.value)} onClick={() => setFilters({ ...filters, types: filters.types.includes(t.value) ? filters.types.filter((v) => v !== t.value) : [...filters.types, t.value] })} className="chip min-h-12 gap-2 px-4 text-sm"><span className="h-2 w-2 rounded-full" style={{ background: TYPE_COLOR[t.value] }} />{TYPE_LABEL[t.value]}</button>)}</div></fieldset>
    <label htmlFor="area-filter" className="mb-2 mt-5 block text-sm font-semibold">Area</label><select id="area-filter" aria-label="Filter by area" value={filters.area} onChange={(e) => setFilters({ ...filters, area: e.target.value })} className="h-12 w-full px-3 text-base"><option value="">All areas</option>{[...new Set([...areas, filters.area].filter(Boolean))].sort().map((area) => <option key={area}>{area}</option>)}</select>
    <fieldset className="mt-5"><legend className="mb-2 text-sm font-semibold">Facilities and timings</legend><p className="mb-3 text-sm text-ink-2">Only reported facilities and community timings are included. Unknown is not a yes.</p><div className="flex flex-wrap gap-2">{FACILITIES.map(([key, label]) => <button key={key} type="button" aria-pressed={filters[key]} onClick={() => setFilters({ ...filters, [key]: !filters[key] })} className="chip min-h-12 px-4 text-sm">{label}</button>)}</div></fieldset>
    <div className="mt-6 flex items-center justify-between gap-3"><button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className="min-h-12 px-2 text-sm font-semibold text-accent-text">Clear filters</button><button type="button" onClick={onClose} className="btn btn-primary min-h-12 px-4 text-sm">Show {count.toLocaleString("en-IN")} places</button></div>
  </dialog>;
}
