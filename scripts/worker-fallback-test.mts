import assert from "node:assert/strict";
import { test } from "node:test";

test("Workers without Supabase serve bundled places but reject submissions", async () => {
  process.env.WHERETOPRAY_WORKERS = "1";
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  delete process.env.TURNSTILE_SECRET_KEY;
  const { repo } = await import("../src/lib/data");
  const { clientIp } = await import("../src/lib/spam");
  const { POST: submitPlace } = await import("../src/app/api/submissions/route");
  const { POST: submitTimetable } = await import("../src/app/api/timetable/route");
  const places = await repo.listPlaces("Bengaluru");
  assert.ok(places.length > 0);

  const startedAt = Date.now() - 4000;
  const placeResponse = await submitPlace(new Request("https://example.test/api/submissions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      kind: "new_place",
      payload: { name: "Example mosque", city: "Bengaluru", lat: "12.97", lng: "77.59" },
      started_at: startedAt,
    }),
  }));
  assert.equal(placeResponse.status, 503);

  const timetable = new FormData();
  timetable.set("started_at", String(startedAt));
  timetable.set("place_id", places[0].id);
  timetable.set("link", "https://example.test/timetable");
  const timetableResponse = await submitTimetable(new Request("https://example.test/api/timetable", {
    method: "POST",
    body: timetable,
  }));
  assert.equal(timetableResponse.status, 503);

  const forwarded = new Headers({ "x-real-ip": "192.0.2.1", "x-forwarded-for": "192.0.2.2" });
  assert.equal(clientIp(new Request("https://example.test", { headers: forwarded })), "unknown");
  forwarded.set("cf-connecting-ip", "192.0.2.3");
  assert.equal(clientIp(new Request("https://example.test", { headers: forwarded })), "192.0.2.3");
});
