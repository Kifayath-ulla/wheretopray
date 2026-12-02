import { readFile, writeFile } from "node:fs/promises";

const manifest = JSON.parse(await readFile(".next/routes-manifest.json", "utf8"));
const globalHeaders = manifest.headers.find(({ source }) => source === "/:path*")?.headers;
if (!globalHeaders?.length) throw new Error("Next.js global security headers are missing");

const contents = ["/*", ...globalHeaders.map(({ key, value }) => `  ${key}: ${value}`), ""].join("\n");
await Promise.all([
  writeFile("public/_headers", contents),
  writeFile(".open-next/assets/_headers", contents),
]);
