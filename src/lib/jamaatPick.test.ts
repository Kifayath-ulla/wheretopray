import assert from "node:assert/strict";
import test from "node:test";
import { jamaatPrefill, pickNextJamaat } from "./jamaatPick";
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
  iqama_times: { dhuhr: "11:57", asr: "12:40" },
};

const noon = new Date("2026-11-30T12:00:00+05:30");

test("timing corrections prefill displayed aliases and clock formats without losing unchanged times", () => {
  assert.deepEqual(jamaatPrefill({ ...masjid, iqama_times: { Fajr: "5:30 AM", dhuhr: "13:17", zuhr: "13:30", Asr: "4:45 pm", Maghrib: "18:20", Isha: "20:15", jumuah: "13:45" }, jumuah_time: "13:15" }), {
    fajr: "05:30", zuhr: "13:17", asr: "16:45", maghrib: "18:20", isha: "20:15", jumuah: "13:15",
  });
  assert.deepEqual(jamaatPrefill({ ...masjid, iqama_times: { fajr: "unavailable", unknown: "12:00" } }), {});
  assert.equal(jamaatPrefill({ ...masjid, jumuah_time: "1:00 PM, 2:00 PM" }).jumuah, "1:00 PM, 2:00 PM");
});

test("a recently ended jamaat does not hide a later jamaat at the same masjid", () => {
  const { pick, withTimes } = pickNextJamaat([masjid], noon);
  assert.equal(pick?.slot.mins, 12 * 60 + 40);
  assert.equal(withTimes, 1);
});

test("the later jamaat is still picked more than five minutes after the ended one", () => {
  const { pick } = pickNextJamaat([masjid], new Date("2026-11-30T12:03:00+05:30"));
  assert.equal(pick?.slot.mins, 12 * 60 + 40);
});

test("an upcoming jamaat that cannot be reached does not hide a later one", () => {
  const { pick } = pickNextJamaat([{ ...masjid, iqama_times: { dhuhr: "12:01", asr: "12:40" } }], noon);
  assert.equal(pick?.slot.key, "asr");
});

test("on Friday Jumu'ah remains preferred when both slots are reachable at the same masjid", () => {
  const { pick, friday } = pickNextJamaat(
    [{ ...masjid, jumuah_time: "13:00" }],
    new Date("2026-11-27T12:00:00+05:30"),
  );
  assert.equal(friday, true);
  assert.equal(pick?.slot.kind, "jumuah");
});

test("on Monday a drive-reachable daily jamaat is picked over a walk-reachable Jumu'ah", () => {
  const { pick } = pickNextJamaat(
    [{ ...masjid, _d: 1, iqama_times: { dhuhr: "12:05" }, jumuah_time: "12:40" }],
    noon,
  );
  assert.equal(pick?.slot.key, "dhuhr");
  assert.equal(pick?.reachableWalk, false);
  assert.equal(pick?.reachableDrive, true);
});

test("on Monday Jumu'ah is not a fallback when all daily jamaats have ended", () => {
  const { pick } = pickNextJamaat(
    [{ ...masjid, iqama_times: { dhuhr: "11:57" }, jumuah_time: "12:40" }],
    noon,
  );
  assert.equal(pick, null);
});

test("a masjid with only expired or unreachable jamaats still counts as having times", () => {
  const { pick, withTimes } = pickNextJamaat(
    [{ ...masjid, iqama_times: { dhuhr: "11:57", asr: "12:01" } }],
    noon,
  );
  assert.equal(pick, null);
  assert.equal(withTimes, 1);
});

test("unusable or missing schedules do not count as having times", () => {
  const { pick, withTimes } = pickNextJamaat(
    [{ ...masjid, iqama_times: { dhuhr: "unknown" } }, { ...masjid, iqama_times: null }],
    noon,
  );
  assert.equal(pick, null);
  assert.equal(withTimes, 0);
});
