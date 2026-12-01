import assert from "node:assert/strict";
import { test } from "node:test";
import { placeJamaatRows } from "./placeJamaat";
import type { Place } from "./types";

const place: Place = {
  id: "test-masjid", slug: "test-masjid", name: "Test Masjid", type: "mosque",
  lat: 12.973, lng: 77.5946, city: "Bengaluru", state: "Karnataka", country: "IN",
  source: "test", source_id: "test-masjid", last_verified: "2026-11-30", status: "verified",
  jumuah_time: "1:00 PM, 2:00 PM", iqama_times: { asr: "16:30" },
};

test("Friday place details keep approved multiple-session Jumu'ah text alongside daily times", () => {
  assert.deepEqual(placeJamaatRows(place, true), [
    { key: "jumuah", label: "Jumu'ah", time: "1:00 PM, 2:00 PM" },
    { key: "asr", label: "Asr jamaat", time: "4:30 pm" },
  ]);
  assert.equal(placeJamaatRows({ ...place, jumuah_time: null, iqama_times: { jumuah: "13:00 / 14:00" } }, true)[0].time, "13:00 / 14:00");
});

test("weekday details omit all Jumu'ah schedules, including a Friday-only listing", () => {
  assert.deepEqual(placeJamaatRows(place, false), [{ key: "asr", label: "Asr jamaat", time: "4:30 pm" }]);
  assert.deepEqual(placeJamaatRows({ ...place, iqama_times: null }, false), []);
});
