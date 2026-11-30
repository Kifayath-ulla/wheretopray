import Explorer from "@/components/Explorer";
import { findCity, repo } from "@/lib/data";

export const revalidate = 60;

const DEFAULT_CITY = "Bengaluru";
const DEFAULT_CENTER: [number, number] = [77.5946, 12.9716];

function median(values: number[]) {
  values.sort((a, b) => a - b);
  return (values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2;
}

export default async function Home({ searchParams }: { searchParams: Promise<{ city?: string | string[] }> }) {
  const { city: slug } = await searchParams;
  const selected = typeof slug === "string" && slug ? await findCity(slug) : null;
  const city = selected?.city ?? DEFAULT_CITY;
  const places = await repo.listPlaces(city);
  const mapped = city === DEFAULT_CITY ? [] : places.filter((p) => Number.isFinite(p.lng) && Number.isFinite(p.lat));
  const center: [number, number] = mapped.length
    ? [median(mapped.map((p) => p.lng)), median(mapped.map((p) => p.lat))]
    : DEFAULT_CENTER;
  // Send only what the Explorer needs, keeping the HTML payload small.
  const slim = places.map((p) => ({
    id: p.id, slug: p.slug, name: p.name, name_local: p.name_local, type: p.type,
    lat: p.lat, lng: p.lng, area: p.area, city: p.city, address: p.address,
    women_section: p.women_section, wudu: p.wudu, parking: p.parking, wheelchair: p.wheelchair,
    phone: p.phone, jumuah_time: p.jumuah_time, iqama_times: p.iqama_times,
    location_quality: p.location_quality,
  })) as typeof places;
  return <Explorer key={selected?.city ?? ""} places={slim} center={center} city={city} openMap={!!selected} />;
}
