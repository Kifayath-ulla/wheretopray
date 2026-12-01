import { citySlug, findCity, repo } from "./data";

const DEFAULT_CITY = "Bengaluru";
const DEFAULT_CENTER: [number, number] = [77.5946, 12.9716];

export const cityMapHref = (city: string) => `/?city=${citySlug(city)}`;

function median(values: number[]) {
  values.sort((a, b) => a - b);
  return (values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2;
}

export async function loadExploreCity(slug?: string | string[]) {
  const selected = typeof slug === "string" && slug ? await findCity(slug) : null;
  const city = selected?.city ?? DEFAULT_CITY;
  let places: Awaited<ReturnType<typeof repo.listPlaces>> = [];
  let loadFailed = false;
  try { places = await repo.listPlaces(city); } catch { loadFailed = true; }
  const mapped = city === DEFAULT_CITY ? [] : places.filter((p) => Number.isFinite(p.lng) && Number.isFinite(p.lat));
  const center: [number, number] = mapped.length
    ? [median(mapped.map((p) => p.lng)), median(mapped.map((p) => p.lat))]
    : DEFAULT_CENTER;
  return { city, places, center, openMap: !!selected, loadFailed };
}
