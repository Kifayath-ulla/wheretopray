import type { Place, PlaceType } from "./types";

export type CityListing = Pick<Place, "id" | "slug" | "name" | "name_local" | "address" | "area" | "type" | "lat" | "lng">;

export function cityPlaceSchemaType(type: PlaceType) {
  return type === "mosque" ? "Mosque" : "PlaceOfWorship";
}

const OTHER = "Other areas";

export function cityAreas(places: CityListing[], query: string) {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const byArea = new Map<string, CityListing[]>();
  for (const place of places) {
    const searchable = [place.name, place.name_local, place.area, place.address].join(" ").toLowerCase();
    if (!terms.every((term) => searchable.includes(term))) continue;
    const area = place.area || OTHER;
    const list = byArea.get(area);
    if (list) list.push(place);
    else byArea.set(area, [place]);
  }
  return [...byArea.entries()].sort(([a], [b]) => a === OTHER ? 1 : b === OTHER ? -1 : a.localeCompare(b));
}
