import assert from "node:assert/strict";
import { test } from "node:test";

test("Supabase moderation queue uses two subrequests even with 60 linked places", async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.example.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fake-key";
  process.env.ADMIN_TOKEN = "fake-admin-token-for-tests";
  const { GET } = await import("../src/app/api/submissions/route");
  const queue = Array.from({ length: 60 }, (_, i) => ({
    id: `submission-${i}`,
    place_id: `place-${i}`,
    current_place: { id: `place-${i}`, name: `Masjid ${i}` },
  }));
  const missing = { id: "missing", place_id: "deleted", current_place: null };
  const rows = [...queue, missing];
  const fetchStub = t.mock.method(globalThis, "fetch", async (input: string) => {
    switch (new URL(input).pathname) {
      case "/rest/v1/rpc/server_admin_throttle": return Response.json(0);
      case "/rest/v1/rpc/admin_list_submissions_with_places": return Response.json(rows);
      default: assert.fail(`Unexpected fetch: ${input}`);
    }
  });
  const request = new Request("https://example.test/api/submissions", {
    headers: { "x-admin-token": process.env.ADMIN_TOKEN },
  });
  const response = await GET(request);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), rows);
  assert.equal(fetchStub.mock.callCount(), 2);
});
