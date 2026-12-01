import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_FILTERS, filterResults, matchesSearch, placesByDistance } from "./exploreResults";
import type { Place } from "./types";

const place = (id: string, extra: Partial<Place> = {}) => ({
  id, slug: id, name: "Central Masjid", name_local: "مسجد", type: "mosque", city: "Bengaluru",
  lat: 12.9716, lng: 77.5946, address: "Near City Library, 560001", area: "Central",
  ...extra,
} as Place);

test("one search matches names, local names, areas, pincodes and landmarks without case sensitivity", () => {
  for (const query of ["MASJID", "مسجد", "central", "560001", "city library", "  central  library "]) {
    assert.equal(matchesSearch(place("a"), query), true, query);
  }
  assert.equal(matchesSearch(place("a"), "Mumbai"), false);
});

test("distance sorting and radius expansion keep coverage independent of filters", () => {
  const records = [place("far", { lat: 13.01 }), place("near"), place("outside", { lat: 14 })];
  const nearby = placesByDistance(records, { lat: 12.9716, lng: 77.5946 });
  assert.deepEqual(nearby.map((p) => p.id), ["near", "far"]);
  assert.deepEqual(filterResults(nearby, "", EMPTY_FILTERS, 2).map((p) => p.id), ["near"]);
  assert.deepEqual(filterResults(nearby, "", EMPTY_FILTERS, 5).map((p) => p.id), ["near", "far"]);
  assert.deepEqual(filterResults(nearby, "", { ...EMPTY_FILTERS, women: true }, 5), []);
  assert.equal(nearby.length, 2, "unknown women's access is a filter zero, not missing coverage");
});

test("facilities require reported yes and jamaat requires a valid stored time", () => {
  const records = [
    place("unknown"), place("no", { women_section: false }),
    place("yes", { women_section: true, iqama_times: { asr: "16:30" } }),
    place("invalid-time", { iqama_times: { asr: "not known" } }),
    place("friday", { jumuah_time: "1:30 PM" }),
  ];
  assert.deepEqual(filterResults(records, "", { ...EMPTY_FILTERS, women: true }).map((p) => p.id), ["yes"]);
  assert.deepEqual(filterResults(records, "", { ...EMPTY_FILTERS, jamaat: true }).map((p) => p.id), ["yes", "friday"]);
  assert.deepEqual(filterResults(records, "", { ...EMPTY_FILTERS, types: ["dargah"] }), []);
});
