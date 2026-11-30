import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import City from "../src/app/city/[slug]/page";
import Bengaluru from "../src/app/city/bengaluru/page";
import Home from "../src/app/page";
import { repo } from "../src/lib/data";
import type { Place } from "../src/lib/types";

const bengaluru = { id: "1", slug: "bengaluru-test", name: "Bengaluru Test Mosque", type: "mosque", city: "Bengaluru", lat: 12.97, lng: 77.59 } satisfies Partial<Place>;
const mumbai = { ...bengaluru, id: "2", slug: "mumbai-test", name: "Mumbai Test Mosque", city: "Mumbai", lat: 19.07, lng: 72.88 };

function stubCities(t: TestContext) {
  t.mock.method(repo, "cities", async () => [
    { city: "Mumbai", state: "Maharashtra", n: 1 },
    { city: "Bengaluru", state: "Karnataka", n: 1 },
  ]);
  t.mock.method(repo, "listPlaces", async (city?: string) => [bengaluru, mumbai].filter((p) => p.city === city));
}

test("city directories link to Explore with their city slug", async (t) => {
  stubCities(t);
  const mumbaiPage = renderToStaticMarkup(await City({ params: Promise.resolve({ slug: "mumbai" }) }));
  const bengaluruPage = renderToStaticMarkup(await Bengaluru());
  assert.match(mumbaiPage, /href="\/\?city=mumbai">Open the map<\/a>/);
  assert.match(bengaluruPage, /href="\/\?city=bengaluru">Open the map<\/a>/);
});

test("Explore starts with Mumbai places and coordinates when requested", async (t) => {
  stubCities(t);
  const { props } = await Home({ searchParams: Promise.resolve({ city: "mumbai" }) });
  assert.deepEqual(props.places.map((p: Place) => p.slug), [mumbai.slug]);
  assert.deepEqual(props.center, [mumbai.lng, mumbai.lat]);
  assert.equal(props.city, "Mumbai");
  assert.equal(props.openMap, true);
});

test("Explore defaults to Bengaluru for missing or unknown cities", async (t) => {
  stubCities(t);
  for (const query of [{}, { city: "unknown" }]) {
    const { props } = await Home({ searchParams: Promise.resolve(query) });
    assert.deepEqual(props.places.map((p: Place) => p.slug), [bengaluru.slug]);
    assert.deepEqual(props.center, [77.5946, 12.9716]);
    assert.equal(props.city, "Bengaluru");
    assert.equal(props.openMap, false);
  }
});
