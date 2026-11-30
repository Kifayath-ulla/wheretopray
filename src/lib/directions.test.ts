import assert from "node:assert/strict";
import { test } from "node:test";
import { googleDirectionsUrl } from "./directions";

test("Google Maps directions use only the stored latitude and longitude", () => {
  const place = { lat: 12.9715987, lng: -77.5, name: "Test place", google_place_id: "unrelated" };
  assert.equal(googleDirectionsUrl(place), "https://www.google.com/maps/dir/?api=1&destination=12.971599,-77.500000");
  assert.equal(googleDirectionsUrl({ lat: 0, lng: 0 }), "https://www.google.com/maps/dir/?api=1&destination=0.000000,0.000000");
});

test("Google Maps directions are omitted when either coordinate is missing", () => {
  assert.equal(googleDirectionsUrl({}), null);
  assert.equal(googleDirectionsUrl({ lat: null, lng: 77.5 }), null);
  assert.equal(googleDirectionsUrl({ lat: 12, lng: undefined }), null);
});

test("Google Maps directions are omitted for invalid coordinates", () => {
  assert.equal(googleDirectionsUrl({ lat: NaN, lng: 77.5 }), null);
  assert.equal(googleDirectionsUrl({ lat: 12, lng: Infinity }), null);
  assert.equal(googleDirectionsUrl({ lat: -91, lng: 77.5 }), null);
  assert.equal(googleDirectionsUrl({ lat: 12, lng: 181 }), null);
});
