import assert from "node:assert/strict";
import { test } from "node:test";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const cityLink = /<a\b[^>]*href="\/city\/bengaluru"/;
const stateLink = /<a\b[^>]*href="\/directory\?state=Karnataka"/;

async function directory(query = "") {
  const response = await fetch(new URL(`/directory${query}`, base));
  assert.equal(response.status, 200);
  return response.text();
}

test("a city query shows matching city links without opening a state first", async () => {
  const html = await directory("?q=%20BeNgal%20");
  assert.match(html, cityLink);
});

test("a state name query shows cities in the matching state", async () => {
  assert.match(await directory("?q=Karnataka"), cityLink);
});

test("a place name query links to the matching place, not an unrelated city or place", async () => {
  const html = await directory("?q=%20GaFoOr%20");
  assert.ok(/<a\b[^>]*href="\/place\/abdul-gafoor-masjid"/.test(html), "Expected a link to Abdul Gafoor Masjid");
  assert.doesNotMatch(html, /<a\b[^>]*href="\/place\/aisha-masjid"/);
  assert.doesNotMatch(html, cityLink);
});

test("a broad place name query shows at most 50 place links and says results were capped", async () => {
  const html = await directory("?q=Masjid");
  assert.equal((html.match(/<a\b[^>]*href="\/place\//g) ?? []).length, 50);
  assert.ok(html.includes("Showing first 50 matching places."));
});

test("exact and prefix place name matches rank ahead of substring matches", async () => {
  const html = await directory("?q=MaSjiD");
  const slugs = Array.from(html.matchAll(/<a\b[^>]*href="\/place\/([^"]+)"/g), ([, slug]) => slug);
  assert.equal(slugs[0], "masjid");
  assert.ok(slugs.slice(1).includes("masjid-e-askari-bangalore"));
  assert.ok(!slugs.includes("abdul-gafoor-masjid"));
});

test("an unmatched query does not show unrelated states", async () => {
  const html = await directory("?q=not-a-directory-location");
  assert.doesNotMatch(html, stateLink);
  assert.doesNotMatch(html, cityLink);
  assert.ok(html.includes("No matching cities, states, or places."));
});

test("blank queries and state browsing still work", async () => {
  assert.match(await directory("?q=%20"), stateLink);
  assert.match(await directory("?state=Karnataka"), cityLink);
  assert.doesNotMatch(await directory("?state=Karnataka&q=not-a-directory-location"), cityLink);
});
