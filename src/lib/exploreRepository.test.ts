import assert from "node:assert/strict";
import { test } from "node:test";
import { SupabaseRepository } from "./data";
import { EMPTY_FILTERS, filterResults } from "./exploreResults";
import type { Place } from "./types";

const full: Place = { id: "a", slug: "a", name: "Masjid", name_local: "مسجد", type: "mosque", lat: 19.07, lng: 72.88, city: "Mumbai", state: "Maharashtra", country: "IN", source: "user", source_id: "fixture", last_verified: "2026-12-01T00:00:00Z", status: "verified", women_section: true, wudu: true, iqama_times: { asr: "16:30" } };
const repository = () => new SupabaseRepository("https://supabase.invalid", "test-key");

test("nearby projection is hydrated, preserving RPC distance/order and all search/filter details", async (t) => {
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/rpc/places_near")) return Response.json([{ id: "b", distance_km: 1 }, { id: "a", distance_km: 2 }, { id: "deleted", distance_km: 3 }]);
    assert.equal(url.searchParams.get("status"), "eq.verified");
    assert.equal(url.searchParams.get("id"), 'in.("b","a","deleted")');
    assert.ok(url.searchParams.get("select")?.includes("iqama_times"));
    return Response.json([full, { ...full, id: "b" }]);
  });
  const results = await repository().near(19.07, 72.88, 10);
  assert.deepEqual(results.map((p) => [p.id, p.distance_km]), [["b", 1], ["a", 2]]);
  assert.equal(filterResults(results, "مسجد", { ...EMPTY_FILTERS, women: true, jamaat: true }).length, 2);
});

test("viewport reads complete verified records across PostgREST pages and honors its cap", async (t) => {
  const ranges: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, options: RequestInit) => {
    const url = new URL(String(input));
    assert.equal(url.searchParams.get("and"), "(lat.gte.18,lat.lte.20,lng.gte.72,lng.lte.73)");
    assert.equal(url.searchParams.get("status"), "eq.verified");
    assert.ok(url.searchParams.get("select")?.includes("women_section"));
    const range = (options.headers as Record<string, string>).Range;
    ranges.push(range);
    return Response.json(Array.from({ length: range === "0-999" ? 1000 : 1 }, (_, i) => ({ ...full, id: `${range}-${i}` })));
  });
  const results = await repository().inBbox(72, 18, 73, 20, 1001);
  assert.deepEqual(ranges, ["0-999", "1000-1000"]);
  assert.equal(results.length, 1001);
  assert.equal(filterResults(results, "مسجد", { ...EMPTY_FILTERS, women: true, jamaat: true }).length, 1001);
});
