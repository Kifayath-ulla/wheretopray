import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { PlaceRepository } from "../src/lib/data.ts";
import { slotsFor } from "../src/lib/jamaatPick.ts";

const token = "local-test-admin-token";
const cwd = process.cwd();
let fixture: string;
let repo: PlaceRepository;

before(async () => {
  fixture = await mkdtemp(join(tmpdir(), "wtp-jamaat-"));
  await mkdir(join(fixture, "data"));
  await writeFile(join(fixture, "data", "places.json"), JSON.stringify([{
    id: "fixture", slug: "fixture", name: "Fixture Masjid", type: "mosque", city: "Bengaluru", lat: 12.97, lng: 77.59,
    iqama_times: { fajr: "05:30", dhuhr: "12:30", isha: "20:00" }, jumuah_time: "13:00",
  }]));
  process.chdir(fixture);
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  process.env.ADMIN_TOKEN = token;
  repo = (await import("../src/lib/data.ts")).repo;
});

after(async () => {
  process.chdir(cwd);
  if (fixture) await rm(fixture, { recursive: true, force: true });
});

test("approving a timing correction merges valid daily times and keeps the other times", async () => {
  const sub = await repo.addSubmission({ kind: "fix", place_id: "fixture", payload: {
    issue: "Timings", jamaat_zuhr: "12:45", jamaat_asr: "16:30", jamaat_maghrib: "6:15", jamaat_fajr: "", jamaat_isha: "25:00", jumuah_time: "13:15",
  } });
  const original = (await repo.getPlace("fixture"))?.iqama_times;
  assert.deepEqual(original, { fajr: "05:30", dhuhr: "12:30", isha: "20:00" });
  await repo.setSubmissionStatus(token, sub.id, "rejected");
  assert.deepEqual((await repo.getPlace("fixture"))?.iqama_times, original);
  const approved = await repo.setSubmissionStatus(token, sub.id, "approved");
  assert(approved && approved !== "unauthorized" && approved.status === "approved");
  const place = await repo.getPlace("fixture");
  assert(place);
  assert.deepEqual(place.iqama_times, { fajr: "05:30", zuhr: "12:45", asr: "16:30", maghrib: "06:15", isha: "20:00" });
  assert.equal(place.jumuah_time, "13:15");
  assert.equal(slotsFor(place, false).find((slot) => slot.key === "dhuhr")?.mins, 12 * 60 + 45);
});

test("approving a new place saves provided daily times and accepts later corrections", async () => {
  const sub = await repo.addSubmission({ kind: "new_place", payload: {
    name: "Test community masjid", lat: "12.97", lng: "77.59", jamaat_fajr: "05:45",
  } });
  await repo.setSubmissionStatus(token, sub.id, "approved");
  const slug = "test-community-masjid";
  assert.deepEqual((await repo.getPlace(slug))?.iqama_times, { fajr: "05:45" });
  const fix = await repo.addSubmission({ kind: "fix", place_id: `user-${sub.id}`, payload: { jamaat_isha: "20:15" } });
  await repo.setSubmissionStatus(token, fix.id, "approved");
  assert.deepEqual((await repo.getPlace(slug))?.iqama_times, { fajr: "05:45", isha: "20:15" });
});

test("conflicting timing reports are applied in approval order, not filing order", async () => {
  const older = await repo.addSubmission({ kind: "fix", place_id: "fixture", payload: { jamaat_asr: "16:40" } });
  const newer = await repo.addSubmission({ kind: "fix", place_id: "fixture", payload: { jamaat_asr: "16:50" } });
  await repo.setSubmissionStatus(token, newer.id, "approved");
  assert.equal((await repo.getPlace("fixture"))?.iqama_times?.asr, "16:50");
  await repo.setSubmissionStatus(token, older.id, "approved");
  assert.equal((await repo.getPlace("fixture"))?.iqama_times?.asr, "16:40");
});
