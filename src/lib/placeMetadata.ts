import type { Metadata } from "next";
import type { Place } from "./types";

export const DEFAULT_SHARE_IMAGE = { url: "/og.png", width: 1200, height: 630, alt: "wheretopray - find a place to pray" };

export function placeMetadata(place: Pick<Place, "slug" | "name" | "type" | "area" | "city">): Metadata {
  const title = `${place.name} - ${place.city}`;
  const location = place.area ? `${place.area}, ${place.city}` : place.city;
  const description = `${place.name}, ${place.type.replace("_", " ")} in ${location}. Location, facilities and prayer times.`;
  const url = `/place/${encodeURIComponent(place.slug)}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", siteName: "wheretopray", title, description, url, images: [DEFAULT_SHARE_IMAGE] },
    twitter: { card: "summary_large_image", title, description, images: [DEFAULT_SHARE_IMAGE.url] },
  };
}
