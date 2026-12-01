import assert from "node:assert/strict";
import test from "node:test";
import { cityAreas, cityPlaceSchemaType, type CityListing } from "./cityListings";
import { PLACE_TYPES } from "./types";

const listings: CityListing[] = [
  { id: "1", slug: "central", name: "Central Masjid", name_local: "ಮಸೀದಿ", area: "Shivaji Nagar", address: "Road 560051", type: "mosque", lat: 12, lng: 77 },
  { id: "2", slug: "garden", name: "Garden Dargah", area: "Cubbon Park", type: "dargah", lat: 12, lng: 77 },
  { id: "3", slug: "prayer-room", name: "Prayer Room", type: "prayer_room", lat: 12, lng: 77 },
];

test("only mosques get the Mosque structured data type", () => {
  for (const { value } of PLACE_TYPES) {
    assert.equal(cityPlaceSchemaType(value), value === "mosque" ? "Mosque" : "PlaceOfWorship");
  }
});

test("city search searches across the name, local name, area and address", () => {
  for (const query of ["  CENTRAL shivaji  ", "ಮಸೀದಿ", "560051"]) {
    assert.deepEqual(cityAreas(listings, query), [["Shivaji Nagar", [listings[0]]]]);
  }
});

test("without search terms, areas are sorted with unknown areas last", () => {
  assert.deepEqual(cityAreas(listings, " ").map(([area]) => area), ["Cubbon Park", "Shivaji Nagar", "Other areas"]);
});

test("no matches or no listings returns no areas", () => {
  assert.deepEqual(cityAreas(listings, "unlisted"), []);
  assert.deepEqual(cityAreas([], ""), []);
});
