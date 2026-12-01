import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { repo } from "./data";
import { cityMapHref, loadExploreCity } from "./exploreCity";
import type { Place } from "./types";

const bengaluru = { id: "1", slug: "bengaluru-test", name: "Bengaluru Test Mosque", type: "mosque", city: "Bengaluru", lat: 12.97, lng: 77.59 } satisfies Partial<Place>;
const mumbai = { ...bengaluru, id: "2", slug: "mumbai-test", name: "Mumbai Test Mosque", city: "Mumbai", lat: 19.07, lng: 72.88 };

function stubCities(t: TestContext) {
  t.mock.method(repo, "cities", async () => [
    { city: "Mumbai", state: "Maharashtra", n: 1 },
    { city: "Bengaluru", state: "Karnataka", n: 1 },
  ]);
  t.mock.method(repo, "listPlaces", async (city?: string) => [bengaluru, mumbai].filter((p) => p.city === city));
}

test("city directories link to Explore with their city slug", () => {
  assert.equal(cityMapHref("Mumbai"), "/?city=mumbai");
  assert.equal(cityMapHref("Bengaluru"), "/?city=bengaluru");
});

test("Explore starts with Mumbai places and coordinates when requested", async (t) => {
  stubCities(t);
  const { places, center, city, openMap } = await loadExploreCity("mumbai");
  assert.deepEqual(places.map((p) => p.slug), [mumbai.slug]);
  assert.deepEqual(center, [mumbai.lng, mumbai.lat]);
  assert.equal(city, "Mumbai");
  assert.equal(openMap, true);
});

test("Explore defaults to Bengaluru for missing or unknown cities", async (t) => {
  stubCities(t);
  for (const slug of [undefined, "unknown", ["mumbai", "bengaluru"]]) {
    const { places, center, city, openMap } = await loadExploreCity(slug);
    assert.deepEqual(places.map((p) => p.slug), [bengaluru.slug]);
    assert.deepEqual(center, [77.5946, 12.9716]);
    assert.equal(city, "Bengaluru");
    assert.equal(openMap, false);
  }
});

test("a failed city read is not reported as successful empty coverage", async (t) => {
  t.mock.method(repo, "listPlaces", async () => { throw new Error("offline"); });
  const result = await loadExploreCity();
  assert.equal(result.loadFailed, true);
  assert.deepEqual(result.places, []);
});
