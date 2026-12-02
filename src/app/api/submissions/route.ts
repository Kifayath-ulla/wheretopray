import { createHash } from "node:crypto";
import { withAdmin } from "@/lib/adminGuard";
import { NextResponse } from "next/server";
import { repo, RateLimitError, SubmissionStorageUnavailableError } from "@/lib/data";
import { ipHash, validatePayload, verifyTurnstile } from "@/lib/spam";

const MIN_FILL_MS = 3000;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED = new Set(["name", "type", "address", "area", "city", "state", "country", "lat", "lng", "jumuah_time", "jamaat_fajr", "jamaat_zuhr", "jamaat_asr", "jamaat_maghrib", "jamaat_isha", "women_section", "wudu", "parking", "issue", "notes", "contact", "access", "access_notes", "opening_hours", "authorized"]);

export async function POST(req: Request) {
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return NextResponse.json({ error: "Invalid submission" }, { status: 415 });
  if (Number(req.headers.get("content-length") ?? 0) > 20_000) return NextResponse.json({ error: "Too large" }, { status: 413 });
  const body = await req.json().catch(() => null);
  if (!body || (body.kind !== "new_place" && body.kind !== "fix") || typeof body.payload !== "object" || !body.payload)
    return NextResponse.json({ error: "Invalid submission" }, { status: 400 });
  const raw = body.payload as Record<string, unknown>;
  // Honeypot: real users never see or fill "website". Pretend success so bots learn nothing.
  if (String(raw.website ?? "").trim()) return NextResponse.json({ ok: true, id: "ignored" });
  const key = req.headers.get("Idempotency-Key");
  if (key !== null && !UUID_V4.test(key)) return NextResponse.json({ error: "Invalid submission key" }, { status: 400 });
  // Time-to-submit check.
  const started = Number(body.started_at);
  if (!isFinite(started) || Date.now() - started < MIN_FILL_MS || Date.now() - started > 24 * 3600e3)
    return NextResponse.json({ error: "That was quick. Please wait a few seconds and submit again." }, { status: 400 });
  if (!(await verifyTurnstile(typeof body.turnstile === "string" ? body.turnstile : undefined, req)))
    return NextResponse.json({ error: "Captcha check failed. Please try again." }, { status: 400 });
  const payload = Object.fromEntries(
    Object.entries(raw).filter(([k]) => ALLOWED.has(k)).map(([k, v]) => [k, String(v ?? "").trim().slice(0, 1000)]).filter(([, v]) => v !== ""),
  ) as Record<string, string>;
  if (payload.country) payload.country = payload.country.toUpperCase();
  const err = validatePayload(body.kind, payload);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  const placeId = body.kind === "fix" ? String(body.place_id ?? "").slice(0, 100) || null : null;
  if (body.kind === "fix" && !placeId) return NextResponse.json({ error: "Missing place" }, { status: 400 });
  // Bind the key to the normalized submission so correcting the form makes a new submission.
  let submissionId: string | undefined;
  if (key) {
    const hash = createHash("sha256")
      .update(JSON.stringify([key.toLowerCase(), body.kind, placeId, Object.entries(payload).sort()]))
      .digest();
    hash[6] = (hash[6] & 0x0f) | 0x80;
    hash[8] = (hash[8] & 0x3f) | 0x80;
    const hex = hash.toString("hex", 0, 16);
    submissionId = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
  }
  try {
    const sub = await repo.addSubmission({ kind: body.kind, place_id: placeId, payload }, ipHash(req), submissionId);
    return NextResponse.json({ ok: true, id: sub.id });
  } catch (e) {
    if (e instanceof RateLimitError) return NextResponse.json({ error: "Too many submissions from your network. Please try again in an hour." }, { status: 429 });
    if (e instanceof SubmissionStorageUnavailableError) return NextResponse.json({ error: "Submissions are temporarily unavailable." }, { status: 503 });
    throw e;
  }
}

async function GET_(req: Request) {
  const token = req.headers.get("x-admin-token") ?? "";
  const list = await repo.listSubmissions(token);
  if (!list) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // Reuse the authenticated place lookup. No schema or approval RPC changes.
  const ids = [...new Set(list.flatMap((s) => s.place_id ? [s.place_id] : []))];
  const records = new Map(await Promise.all(ids.map(async (id) => {
    const places = await repo.adminSearch(token, id);
    return [id, places?.find((p) => p.id === id) ?? null] as const;
  })));
  return NextResponse.json(list.map((s) => ({ ...s, current_place: s.place_id ? records.get(s.place_id) ?? null : null })), { headers: { "Cache-Control": "no-store" } });
}

export const GET = (req: Request) => withAdmin(req, () => GET_(req));
