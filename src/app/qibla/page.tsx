import type { Metadata } from "next";
import { notFound } from "next/navigation";
import QiblaCompass from "@/components/QiblaLazy";
import { repo } from "@/lib/data";

export const metadata: Metadata = { title: "Qibla direction finder", description: "Live qibla compass: the great-circle direction to the Kaaba from where you are, in degrees, with distance." };

export default async function QiblaPage({ searchParams }: { searchParams: Promise<{ place?: string | string[] }> }) {
  const { place: slug } = await searchParams;
  const place = typeof slug === "string" && slug ? await repo.getPlace(slug) : null;
  if (slug !== undefined && !place) notFound();
  const initial = place ? { lat: place.lat, lng: place.lng, label: `${place.name}, ${place.city}` } : undefined;
  return (
    <main className="mx-auto max-w-md space-y-4 px-4 pb-8 pt-4">
      <h1 className="text-3xl font-bold tracking-tight">Qibla direction</h1>
      <div className="card p-5 pt-6">
        <QiblaCompass key={place ? `place:${place.slug}` : "personal"} initial={initial} />
      </div>
      <p className="text-sm text-ink-2">Bearing is the initial great-circle direction to the Kaaba (21.4225, 39.8262), measured clockwise from true north. Phone compasses can be off by several degrees near metal or electronics.</p>
    </main>
  );
}
