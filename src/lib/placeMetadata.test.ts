import assert from "node:assert/strict";
import test from "node:test";
import { placeMetadata } from "./placeMetadata";

test("place pages override the site-wide Open Graph and Twitter previews", () => {
  const metadata = placeMetadata({
    name: "Abdul Gafoor Masjid",
    slug: "abdul-gafoor-masjid",
    type: "mosque",
    area: "Kaverappa Layout",
    city: "Bengaluru",
  });
  const title = "Abdul Gafoor Masjid - Bengaluru";
  const description = "Abdul Gafoor Masjid, mosque in Kaverappa Layout, Bengaluru. Location, facilities and prayer times.";
  const url = "/place/abdul-gafoor-masjid";

  assert.equal(metadata.title, title);
  assert.equal(metadata.description, description);
  assert.deepEqual(metadata.alternates, { canonical: url });
  assert.deepEqual(metadata.openGraph, {
    type: "website",
    siteName: "wheretopray",
    title,
    description,
    url,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "wheretopray - find a place to pray" }],
  });
  assert.deepEqual(metadata.twitter, { card: "summary_large_image", title, description, images: ["/og.png"] });
});

test("place descriptions omit the area when it is unknown", () => {
  const metadata = placeMetadata({
    name: "Airport Prayer Room",
    slug: "airport-prayer-room",
    type: "prayer_room",
    city: "Bengaluru",
  });
  assert.equal(metadata.description, "Airport Prayer Room, prayer room in Bengaluru. Location, facilities and prayer times.");
});
