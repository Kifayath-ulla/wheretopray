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

test("an unmatched query does not show unrelated states", async () => {
  const html = await directory("?q=not-a-directory-location");
  assert.doesNotMatch(html, stateLink);
  assert.doesNotMatch(html, cityLink);
});

test("blank queries and state browsing still work", async () => {
  assert.match(await directory("?q=%20"), stateLink);
  assert.match(await directory("?state=Karnataka"), cityLink);
  assert.doesNotMatch(await directory("?state=Karnataka&q=not-a-directory-location"), cityLink);
});
