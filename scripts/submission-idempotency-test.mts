import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

test("a lost submission response can be retried without adding another queue entry", async () => {
  const cwd = process.cwd();
  const sandbox = await mkdtemp(path.join(tmpdir(), "wheretopray-submissions-"));
  try {
    process.chdir(sandbox);
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.TURNSTILE_SECRET_KEY;
    const { POST } = await import("../src/app/api/submissions/route");
    const started_at = Date.now() - 4000;
    const payload = { name: "Example mosque", city: "Bengaluru", lat: "12.97", lng: "77.59" };
    async function send(key: string, fields = payload) {
      const response = await POST(new Request("http://localhost/api/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": key },
        body: JSON.stringify({ kind: "new_place", payload: fields, started_at }),
      }));
      assert.equal(response.status, 200);
      return (await response.json()).id;
    }

    const key = randomUUID();
    // The first response got as far as the server, but was never seen by the client.
    const originalId = await send(key);
    const retries = await Promise.all([send(key), send(key)]);
    assert.deepEqual(retries, [originalId, originalId]);
    const newKey = randomUUID();
    const [newId, simultaneousId] = await Promise.all([send(newKey), send(newKey)]);
    assert.equal(newId, simultaneousId);
    const editedId = await send(key, { ...payload, name: "Edited mosque" });
    const queue = JSON.parse(await readFile("data/queue/submissions.json", "utf8"));
    assert.equal(new Set([originalId, newId, editedId]).size, 3);
    assert.deepEqual(queue.map(({ id }: { id: string }) => id), [originalId, newId, editedId]);
  } finally {
    process.chdir(cwd);
    await rm(sandbox, { recursive: true, force: true });
  }
});
