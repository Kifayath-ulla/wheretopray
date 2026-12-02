import assert from "node:assert/strict";
import { test } from "node:test";
import type { QueueSubmission } from "./data";
import { submissionDiff, submissionPoint } from "./submissionDiff";
import type { Place } from "./types";

const place: Place = {
  id: "p", slug: "current-masjid", name: "Current Masjid", type: "mosque", lat: 12.97, lng: 77.59,
  city: "Bengaluru", state: "Karnataka", country: "IN", source: "osm", source_id: "p", last_verified: "2026-01-01T00:00:00Z",
  iqama_times: { dhuhr: "12:30", fajr: "05:30" }, jumuah_time: "13:30", women_section: true, status: "verified",
};
const submission = (payload: Record<string, unknown>, current_place: Place | null = place): QueueSubmission => ({ id: "s", kind: "fix", place_id: "p", payload, status: "pending", created_at: "2026-01-01T00:00:00Z", current_place });

test("diff shows only submitted changes, resolves Zuhr aliases, and preserves omitted timings", () => {
  const rows = submissionDiff(submission({ name: place.name, jamaat_zuhr: "12:45", jamaat_asr: "16:30", jamaat_fajr: "", notes: "Timing correction" }));
  assert.deepEqual(rows.map(({ key, before, after }) => ({ key, before, after })), [{ key: "jamaat_zuhr", before: "12:30", after: "12:45" }, { key: "jamaat_asr", before: "Not recorded", after: "16:30" }]);
  assert(rows.every((row) => !row.manual));
});
test("facilities and type are marked as manual edits; equivalent booleans are not changes", () => {
  assert.deepEqual(submissionDiff(submission({ women_section: "yes" })), []);
  assert(submissionDiff(submission({ type: "musalla", wudu: "yes" })).every((r) => r.manual));
  assert.equal(submissionDiff(submission({ issue: "Permanently closed" }))[0].after, "Closed");
});
test("current timing comparisons use the same legacy aliases and precedence as the public timetable", () => {
  const current = { ...place, jumuah_time: null, iqama_times: { Fajr: "5:30 AM", dhuhr: "12:15", zuhr: "12:30", Asr: "4:30 PM", Maghrib: "18:15", Isha: "8:00 PM", jumuah: "1:30 PM" } };
  const rows = submissionDiff(submission({ jamaat_fajr: "05:30", jamaat_zuhr: "12:45", jamaat_asr: "16:30", jamaat_maghrib: "18:15", jamaat_isha: "20:00", jumuah_time: "13:30" }, current));
  assert.deepEqual(rows.map(({ key, before, after }) => ({ key, before, after })), [{ key: "jamaat_zuhr", before: "12:15", after: "12:45" }]);
  assert.equal(submissionDiff(submission({ jumuah_time: "Session 1 13:00; Session 2 14:00" }, { ...current, jumuah_time: "Session 1 13:15; Session 2 14:15" }))[0].before, "Session 1 13:15; Session 2 14:15");
});
test("new and missing records have no invented current values", () => {
  const s = { ...submission({ name: "New Masjid", lat: "0", lng: "0" }, null), kind: "new_place" as const };
  assert(submissionDiff(s).every((r) => r.before === "Not recorded" && !r.manual));
  assert.deepEqual(submissionPoint(s), { lat: 0, lng: 0, proposed: true });
});
test("map uses a complete valid proposed pair or the current record, never a partial or invalid pin", () => {
  for (const payload of [{ lat: "", lng: "" }, { lat: "91", lng: "77" }, { lat: "12" }, { lat: "no", lng: "77" }]) assert.deepEqual(submissionPoint(submission(payload)), { lat: place.lat, lng: place.lng, proposed: false });
  assert.equal(submissionPoint(submission({}, null)), null);
});
