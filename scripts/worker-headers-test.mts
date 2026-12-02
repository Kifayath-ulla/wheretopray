import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

test("Workers static assets inherit Next.js global headers and hashed asset caching", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "wheretopray-worker-headers-"));
  try {
    await Promise.all(["public", ".next", ".open-next/assets"].map((dir) => mkdir(path.join(cwd, dir), { recursive: true })));
    await writeFile(path.join(cwd, ".next/routes-manifest.json"), JSON.stringify({
      headers: [
        { source: "/:path*", headers: [
          { key: "Content-Security-Policy", value: "connect-src 'self' https://supabase.example.test" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ] },
        { source: "/admin/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
      ],
    }));
    execFileSync(process.execPath, [path.join(import.meta.dirname, "generate-worker-headers.mjs")], { cwd });
    const expected = [
      "/*",
      "  Content-Security-Policy: connect-src 'self' https://supabase.example.test",
      "  X-Content-Type-Options: nosniff",
      "",
      "/_next/static/*",
      "  Cache-Control: public, max-age=31536000, immutable",
      "",
    ].join("\n");
    for (const file of ["public/_headers", ".open-next/assets/_headers"]) {
      assert.equal(await readFile(path.join(cwd, file), "utf8"), expected);
    }
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
