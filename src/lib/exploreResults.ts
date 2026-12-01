import { distanceKm } from "./geo";
import { slotsFor } from "./jamaatPick";
import type { Place, PlaceType } from "./types";

export const EXPLORE_RADII = [2, 5, 10] as const;
export const MAX_EXPLORE_RADIUS = 10;
export type ResultPlace = Place & { _d?: number };
export type ExploreFilters = {
  types: PlaceType[];
  area: string;
  women: boolean;
  wudu: boolean;
  parking: boolean;
  wheelchair: boolean;
  jamaat: boolean;
};
export const EMPTY_FILTERS: ExploreFilters = {
  types: [], area: "", women: false, wudu: false, parking: false, wheelchair: false, jamaat: false,
};

export function matchesSearch(p: Place, query: string) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const text = [p.name, p.name_local, p.area, p.address, p.city].filter(Boolean).join(" ").toLocaleLowerCase();
  return words.every((word) => text.includes(word));
}

/** Distances and coverage use unfiltered records, never facility/name-filtered results. */
export function placesByDistance(places: Place[], location: { lat: number; lng: number } | null): ResultPlace[] {
  if (!location) return places;
  return places.map((p) => ({ ...p, _d: distanceKm(location.lat, location.lng, p.lat, p.lng) }))
    .filter((p) => p._d <= MAX_EXPLORE_RADIUS).sort((a, b) => a._d - b._d);
}

export function filterResults(places: ResultPlace[], query: string, filters: ExploreFilters, radius?: number) {
  return places.filter((p) => matchesSearch(p, query)
    && (!filters.types.length || filters.types.includes(p.type))
    && (!filters.area || p.area === filters.area)
    && (!filters.women || p.women_section === true)
    && (!filters.wudu || p.wudu === true)
    && (!filters.parking || p.parking === true)
    && (!filters.wheelchair || p.wheelchair === true)
    && (!filters.jamaat || slotsFor(p, true).length > 0)
    && (radius == null || (p._d != null && p._d <= radius)));
}
