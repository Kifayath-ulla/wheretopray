import assert from "node:assert/strict";
import { test } from "node:test";
import { submissionDiff, submissionPoint, type QueueSubmission } from "./submissionDiff";
import type { Place } from "./types";

const place = { id: "p", name: "Current Masjid", type: "mosque", lat: 12.97, lng: 77.59, iqama_times: { dhuhr: "12:30", fajr: "05:30" }, jumuah_time: "13:30", women_section: true, status: "verified" } as Place;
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
test("new and missing records have no invented current values", () => {
  const s = { ...submission({ name: "New Masjid", lat: "0", lng: "0" }, null), kind: "new_place" as const };
  assert(submissionDiff(s).every((r) => r.before === "Not recorded" && !r.manual));
  assert.deepEqual(submissionPoint(s), { lat: 0, lng: 0, proposed: true });
});
test("map uses a complete valid proposed pair or the current record, never a partial or invalid pin", () => {
  for (const payload of [{ lat: "", lng: "" }, { lat: "91", lng: "77" }, { lat: "12" }, { lat: "no", lng: "77" }]) assert.deepEqual(submissionPoint(submission(payload)), { lat: place.lat, lng: place.lng, proposed: false });
  assert.equal(submissionPoint(submission({}, null)), null);
});
