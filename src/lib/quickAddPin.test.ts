import assert from "node:assert/strict";
import { test } from "node:test";
import { confirmedPin } from "./quickAddPin";

test("Quick Add does not accept the Bengaluru map seed as submission coordinates", () => {
  assert.equal(confirmedPin({ lat: 12.9716, lng: 77.5946, source: "seed" }), null);
});

test("Quick Add accepts a GPS fix or a manually placed pin", () => {
  const point = { lat: 18.9219, lng: 72.8334 };
  const coordinates = { lat: "18.9219", lng: "72.8334" };
  assert.deepEqual(confirmedPin({ ...point, source: "gps" }), coordinates);
  assert.deepEqual(confirmedPin({ ...point, source: "manual" }), coordinates);
});

test("Quick Add does not accept missing or invalid coordinates", () => {
  assert.equal(confirmedPin(null), null);
  assert.equal(confirmedPin({ lat: NaN, lng: 72.8334, source: "gps" }), null);
});
