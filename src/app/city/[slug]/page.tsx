import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import CityListings from "@/components/CityListings";
import { cityPlaceSchemaType } from "@/lib/cityListings";
import { repo, citySlug, findCity } from "@/lib/data";
import { cityMapHref } from "@/lib/exploreCity";
import { PLACE_TYPES } from "@/lib/types";

export const revalidate = 60;
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await findCity((await params).slug);
  if (!c) return { title: "City not found" };
  return {
    title: `Mosques, dargahs and prayer rooms in ${c.city}`,
    description: `Directory of masjids, dargahs, idgahs and prayer rooms in ${c.city}, ${c.state}, with map, areas and prayer times.`,
    alternates: { canonical: `/city/${citySlug(c.city)}` },
  };
}

export default async function City({ params }: Props) {
  const c = await findCity((await params).slug);
  if (!c) notFound();
  const places = await repo.listPlaces(c.city);
  const jsonLd = {
    "@context": "https://schema.org", "@type": "ItemList", name: `Mosques in ${c.city}`,
    itemListElement: places.slice(0, 100).map((p, i) => ({ "@type": "ListItem", position: i + 1, item: { "@type": cityPlaceSchemaType(p.type), name: p.name, geo: { "@type": "GeoCoordinates", latitude: p.lat, longitude: p.lng } } })),
  };
  return (
    <main className="mx-auto max-w-3xl px-4 pb-10 pt-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <p className="text-xs text-ink-3"><Link href="/directory" className="underline">Directory</Link> / {c.state}</p>
      <h1 className="page-title">Mosques, dargahs and prayer rooms in {c.city}</h1>
      <p className="mt-2 text-ink-2">{places.length} places listed. {PLACE_TYPES.map((t) => [t, places.filter((p) => p.type === t.value).length] as const).filter(([, n]) => n).map(([t, n]) => `${n} ${t.label.toLowerCase()}`).join(", ")}.</p>
      <p className="mt-1 text-sm"><Link href={cityMapHref(c.city)} className="font-medium text-accent-text hover:underline">Open the map</Link> - missing a place? <Link href="/submit" className="font-medium text-accent-text hover:underline">Add it</Link>.</p>
      <CityListings places={places.map(({ id, slug, name, name_local, address, area, type, lat, lng }) => ({ id, slug, name, name_local, address, area, type, lat, lng }))} />
      <p className="mt-8 text-xs text-ink-3">Data © OpenStreetMap contributors (ODbL), Overture Maps Foundation (CDLA-Permissive-2.0 / ODbL), Wikidata (CC0), community submissions.</p>
    </main>
  );
}
