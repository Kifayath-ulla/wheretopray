import assert from "node:assert/strict";
import test from "node:test";
import { pickNextJamaat } from "./jamaatPick";
import type { Place } from "./types";

const masjid: Place & { _d: number } = {
  id: "test-masjid",
  slug: "test-masjid",
  name: "Test Masjid",
  type: "mosque",
  lat: 12.973,
  lng: 77.5946,
  city: "Bengaluru",
  state: "Karnataka",
  country: "IN",
  source: "test",
  source_id: "test-masjid",
  last_verified: "2026-11-30",
  status: "verified",
  _d: 0.15,
  jumuah_time: "13:15",
};

const mondayNoon = new Date("2026-11-30T12:00:00+05:30");

test("Explore does not recommend Jumu'ah on Monday after the daily jamaats have ended", () => {
  const { pick, withTimes } = pickNextJamaat([{ ...masjid, iqama_times: { fajr: "05:30" } }], mondayNoon);
  assert.equal(pick?.slot.kind ?? null, null);
  assert.equal(withTimes, 1);
});

test("a Friday-only schedule does not count as having Monday times", () => {
  const { pick, withTimes } = pickNextJamaat([masjid], mondayNoon);
  assert.equal(pick?.slot.kind ?? null, null);
  assert.equal(withTimes, 0);
});

test("Explore recommends Jumu'ah on Friday", () => {
  const { pick, friday, withTimes } = pickNextJamaat([masjid], new Date("2026-11-27T12:00:00+05:30"));
  assert.equal(friday, true);
  assert.equal(pick?.slot.kind, "jumuah");
  assert.equal(pick?.slot.mins, 13 * 60 + 15);
  assert.equal(withTimes, 1);
});
