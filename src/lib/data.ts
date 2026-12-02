/**
 * Data-access layer. With NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY set, places and
 * submissions live in Supabase (see supabase/migrations/0002_supabase_live.sql). Admin actions go
 * through SECURITY DEFINER RPCs that verify the admin token against a hash stored in the database.
 * Without those env vars it falls back to data/places.json + data/queue/submissions.json.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import bundledPlaces from "../../data/places.json";
import { PLACE_TYPES, type Place, type PlaceType } from "./types";
import { distanceKm } from "./geo";
import { isAdmin } from "./admin";

export interface Submission {
  id: string;
  kind: "new_place" | "fix" | "timetable";
  place_id?: string | null;
  payload: Record<string, unknown>;
  status: "pending" | "approved" | "rejected";
  created_at: string;
}

export type QueueSubmission = Submission & { current_place: Place | null };

export interface PlaceRepository {
  listPlaces(city?: string): Promise<Place[]>;
  searchPlaceNames(query: string, limit: number, state?: string): Promise<PlaceNameMatch[]>;
  getPlace(slug: string): Promise<Place | null>;
  near(lat: number, lng: number, radiusKm: number): Promise<(Place & { distance_km: number })[]>;
  addSubmission(s: Omit<Submission, "id" | "status" | "created_at">, ipHash?: string, submissionId?: string): Promise<Submission>;
  /** Returns null when the admin token is not valid. */
  listSubmissions(token: string): Promise<QueueSubmission[] | null>;
  /** Returns "unauthorized" when the admin token is not valid. */
  setSubmissionStatus(token: string, id: string, status: Submission["status"]): Promise<Submission | null | "unauthorized">;
  cities(): Promise<CityCount[]>;
  slugs(): Promise<{ slug: string; last_verified: string }[]>;
  inBbox(w: number, s: number, e: number, n: number, limit?: number): Promise<Place[]>;
  adminSearch(token: string, q: string): Promise<Place[] | null>;
  adminUpdate(token: string, id: string, patch: Record<string, unknown>): Promise<Place | null | "unauthorized">;
  adminDelete(token: string, id: string): Promise<boolean | "unauthorized">;
  adminSetAccess(token: string, id: string, patch: Record<string, unknown>): Promise<Place | null | "unauthorized">;
}

export class RateLimitError extends Error { constructor() { super("rate_limited"); } }
export class SubmissionStorageUnavailableError extends Error {}
export interface CityCount { state: string; city: string; n: number }
type PlaceNameMatch = Pick<Place, "slug" | "name" | "name_local" | "city" | "lat" | "lng">;
export const citySlug = (c: string) => c.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export async function findCity(slug: string) {
  const all = await repo.cities();
  return all.filter((c) => citySlug(c.city) === slug).sort((a, b) => b.n - a.n)[0] ?? null;
}

/** Revalidation window for cached place reads. Admin changes also trigger revalidateTag("places") for instant refresh. */
export const PLACES_TTL = 60;

const DATA = path.join(process.cwd(), "data");
const QUEUE = path.join(DATA, "queue", "submissions.json");
const onWorkers = process.env.WHERETOPRAY_WORKERS === "1";
const DAILY_PRAYERS = ["fajr", "zuhr", "asr", "maghrib", "isha"] as const;

function mergeSubmittedJamaat(payload: Submission["payload"], existing?: Place["iqama_times"]): Place["iqama_times"] {
  const times: Record<string, string> = {};
  for (const prayer of DAILY_PRAYERS) {
    const time = payload[`jamaat_${prayer}`];
    if (typeof time === "string" && /^([01]?[0-9]|2[0-3]):[0-5][0-9]$/.test(time.trim())) {
      times[prayer] = time.trim().padStart(5, "0");
    }
  }
  if (!Object.keys(times).length) return existing;
  const merged = { ...existing, ...times };
  if (times.zuhr) { delete merged.dhuhr; delete merged.Zuhr; }
  return merged;
}

class JsonRepository implements PlaceRepository {
  private base: Place[] | null = null;
  private queueMutation: Promise<unknown> = Promise.resolve();
  /** Imported places plus approved community submissions (new places added, fixes applied). */
  private async all(): Promise<Place[]> {
    if (!this.base) {
      this.base = onWorkers
        ? bundledPlaces as unknown as Place[]
        : JSON.parse(await fs.readFile(path.join(DATA, "places.json"), "utf8")) as Place[];
    }
    const approved = (await this.readQueue()).filter((s) => s.status === "approved");
    const places = this.base.map((p) => ({ ...p }));
    const byId = new Map(places.map((p) => [p.id, p]));
    const slugs = new Set(places.map((p) => p.slug));
    for (const s of approved) {
      const pl = s.payload as Record<string, string>;
      if (s.kind === "new_place") {
        const lat = parseFloat(pl.lat), lng = parseFloat(pl.lng);
        if (!pl.name || !isFinite(lat) || !isFinite(lng)) continue;
        let slug = pl.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "place";
        if (slugs.has(slug)) slug = `${slug}-${s.id.slice(0, 6)}`;
        slugs.add(slug);
        const type = (PLACE_TYPES.some((t) => t.value === pl.type) ? pl.type : "mosque") as PlaceType;
        const place: Place = {
          id: `user-${s.id}`, slug, name: pl.name, type, lat, lng, address: pl.address || null, area: pl.area || null,
          city: "Bengaluru", state: "Karnataka", country: "IN",
          women_section: pl.women_section === "yes" ? true : null, wudu: pl.wudu === "yes" ? true : null,
          parking: pl.parking === "yes" ? true : null, wheelchair: null, phone: null, website: null,
          jumuah_time: pl.jumuah_time || null, iqama_times: mergeSubmittedJamaat(s.payload) ?? null, source: "user", source_id: s.id, sources: ["user"],
          source_ids: { user: [s.id] }, last_verified: s.created_at, status: "verified",
        };
        places.push(place);
        byId.set(place.id, place);
      } else if (s.kind === "fix" && s.place_id) {
        const p = byId.get(s.place_id);
        if (!p) continue;
        if (pl.issue === "Permanently closed") { const i = places.indexOf(p); if (i >= 0) places.splice(i, 1); continue; }
        for (const k of ["name", "address", "jumuah_time", "phone", "website"] as const) if (pl[k]) (p as unknown as Record<string, unknown>)[k] = pl[k];
        p.iqama_times = mergeSubmittedJamaat(s.payload, p.iqama_times);
        const lat = parseFloat(pl.lat), lng = parseFloat(pl.lng);
        if (isFinite(lat) && isFinite(lng)) { p.lat = lat; p.lng = lng; }
        p.last_verified = s.created_at;
      }
    }
    return places;
  }
  async listPlaces(city?: string) {
    const all = await this.all();
    return city ? all.filter((p) => p.city.toLowerCase() === city.toLowerCase()) : all;
  }
  async searchPlaceNames(query: string, limit: number, state?: string) {
    const term = query.toLowerCase();
    function rank(name: string) {
      const value = name.toLowerCase();
      if (value === term) return 0;
      if (value.startsWith(term)) return 1;
      return value.includes(term) ? 2 : 3;
    }
    return (await this.all())
      .filter((p) => p.status === "verified" && (!state || p.state === state))
      .map((place) => ({ place, rank: Math.min(rank(place.name), rank(place.name_local ?? "")) }))
      .filter((match) => match.rank < 3)
      .sort((a, b) => a.rank - b.rank || a.place.name.localeCompare(b.place.name) || a.place.slug.localeCompare(b.place.slug))
      .slice(0, limit)
      .map(({ place }) => place);
  }
  async getPlace(slug: string) {
    return (await this.all()).find((p) => p.slug === slug) ?? null;
  }
  async near(lat: number, lng: number, radiusKm: number) {
    return (await this.all())
      .map((p) => ({ ...p, distance_km: distanceKm(lat, lng, p.lat, p.lng) }))
      .filter((p) => p.distance_km <= radiusKm)
      .sort((a, b) => a.distance_km - b.distance_km);
  }
  async cities() {
    const m = new Map<string, CityCount>();
    for (const p of await this.all()) { const k = p.state + "|" + p.city; const c = m.get(k) ?? { state: p.state, city: p.city, n: 0 }; c.n++; m.set(k, c); }
    return [...m.values()];
  }
  async slugs() { return (await this.all()).map((p) => ({ slug: p.slug, last_verified: p.last_verified })); }
  async inBbox(w: number, s: number, e: number, n: number, limit = 2000) {
    return (await this.all()).filter((p) => p.lat >= s && p.lat <= n && p.lng >= w && p.lng <= e).slice(0, limit);
  }
  async adminSearch(token: string, q: string) {
    if (!isAdmin(token)) return null;
    const t = q.toLowerCase();
    return (await this.all()).filter((p) => !t || p.name.toLowerCase().includes(t) || p.id === q).slice(0, 50);
  }
  async adminUpdate(): Promise<Place | null | "unauthorized"> { return null; }
  async adminDelete(): Promise<boolean | "unauthorized"> { return false; }
  async adminSetAccess(): Promise<Place | null | "unauthorized"> { return null; }
  private async readQueue(): Promise<Submission[]> {
    if (onWorkers) return [];
    try { return JSON.parse(await fs.readFile(QUEUE, "utf8")); } catch { return []; }
  }
  private async writeQueue(q: Submission[]) {
    await fs.mkdir(path.dirname(QUEUE), { recursive: true });
    await fs.writeFile(QUEUE, JSON.stringify(q, null, 2));
  }
  private mutateQueue<T>(mutate: () => Promise<T>): Promise<T> {
    const result = this.queueMutation.then(mutate);
    this.queueMutation = result.catch(() => {});
    return result;
  }
  async addSubmission(s: Omit<Submission, "id" | "status" | "created_at">, _ipHash?: string, submissionId = randomUUID()) {
    if (onWorkers) throw new SubmissionStorageUnavailableError();
    return this.mutateQueue(async () => {
      const q = await this.readQueue();
      const existing = q.find((item) => item.id === submissionId);
      if (existing) return existing;
      const sub: Submission = { ...s, id: submissionId, status: "pending", created_at: new Date().toISOString() };
      q.push(sub);
      await this.writeQueue(q);
      return sub;
    });
  }
  async listSubmissions(token: string) {
    if (!isAdmin(token)) return null;
    const queue = await this.readQueue();
    const places = queue.some((s) => s.place_id) ? await this.all() : [];
    const byId = new Map(places.map((p) => [p.id, p]));
    return queue.sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((s) => ({ ...s, current_place: s.place_id ? byId.get(s.place_id) ?? null : null }));
  }
  async setSubmissionStatus(token: string, id: string, status: Submission["status"]) {
    if (!isAdmin(token)) return "unauthorized" as const;
    return this.mutateQueue(async () => {
      const q = await this.readQueue();
      const index = q.findIndex((x) => x.id === id);
      const s = q[index];
      if (!s) return null;
      s.status = status;
      if (status === "approved" && s.kind === "fix") {
        // Approved corrections replay in queue order; the latest approval goes last.
        q.splice(index, 1);
        q.push(s);
      }
      await this.writeQueue(q);
      return s;
    });
  }
}

const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SB_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const PLACE_COLS =
  "id,slug,name,name_local,type,lat,lng,address,area,city,state,country,denomination,women_section,wudu,parking,wheelchair,phone,website,jumuah_time,iqama_times,jamaat_confirmed_at,location_quality,access,access_notes,opening_hours,access_confirmed_at,source,source_id,sources,source_ids,last_verified,status";

export class SupabaseRepository implements PlaceRepository {
  constructor(private url: string, private key: string) {}
  private headers(extra: Record<string, string> = {}) {
    return { apikey: this.key, Authorization: `Bearer ${this.key}`, "content-type": "application/json", ...extra };
  }
  private async get<T>(qs: string, range?: [number, number]): Promise<T[]> {
    const r = await fetch(`${this.url}/rest/v1/${qs}`, {
      headers: this.headers(range ? { Range: `${range[0]}-${range[1]}` } : {}),
      next: { revalidate: PLACES_TTL, tags: ["places"] },
    });
    if (!r.ok) throw new Error(`Supabase fetch failed: ${r.status}`);
    return (await r.json()) as T[];
  }
  private async paged<T>(qs: string, limit = Infinity): Promise<T[]> {
    const out: T[] = [];
    for (let from = 0; from < limit; from += 1000) {
      const page = await this.get<T>(qs, [from, Math.min(from + 999, limit - 1)]);
      out.push(...page);
      if (page.length < 1000) break;
    }
    return out;
  }
  private async pubRpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const r = await fetch(`${this.url}/rest/v1/rpc/${fn}`, {
      method: "POST", headers: this.headers(), body: JSON.stringify(args),
      next: { revalidate: PLACES_TTL, tags: ["places"] },
    });
    if (!r.ok) throw new Error(`Supabase rpc ${fn} failed: ${r.status}`);
    return (await r.json()) as T;
  }
  /** Places for one city (or all places when no city is given, avoid on large sets). */
  async listPlaces(city?: string) {
    const f = city ? `&city=eq.${encodeURIComponent(city)}` : "";
    return this.paged<Place>(`places?select=${PLACE_COLS}&status=eq.verified${f}&order=name.asc`);
  }
  async searchPlaceNames(query: string, limit: number, state?: string) {
    const pattern = query.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
    const ranked = await Promise.all([`^${pattern}$`, `^${pattern}`, pattern].map((term) => {
      const quoted = '"' + term.replace(/[\\"]/g, "\\$&") + '"';
      const params = new URLSearchParams({
        select: "slug,name,name_local,city,lat,lng",
        status: "eq.verified",
        or: `(name.imatch.${quoted},name_local.imatch.${quoted})`,
        order: "name.asc,slug.asc",
        limit: String(limit),
      });
      if (state) params.set("state", `eq.${state}`);
      return this.get<PlaceNameMatch>(`places?${params}`);
    }));
    const matches = new Map<string, PlaceNameMatch>();
    for (const place of ranked.flat()) {
      if (!matches.has(place.slug)) matches.set(place.slug, place);
      if (matches.size >= limit) break;
    }
    return [...matches.values()];
  }
  async getPlace(slug: string) {
    const r = await this.get<Place>(`places?select=${PLACE_COLS}&status=eq.verified&slug=eq.${encodeURIComponent(slug)}&limit=1`);
    return r[0] ?? null;
  }
  async near(lat: number, lng: number, radiusKm: number) {
    // The spatial RPC returns a projection, not Place. Hydrate before exposing it
    // to shared search/filters, including records outside the initial city.
    const hits = await this.pubRpc<{ id: string; distance_km: number }[]>("places_near", { p_lat: lat, p_lng: lng, p_radius_km: Math.min(Math.max(radiusKm, 0.1), 50), p_limit: 500, p_offset: 0 });
    const full = new Map<string, Place>();
    for (let from = 0; from < hits.length; from += 100) {
      const params = new URLSearchParams({
        select: PLACE_COLS, status: "eq.verified",
        id: `in.(${hits.slice(from, from + 100).map((p) => JSON.stringify(p.id)).join(",")})`,
      });
      for (const p of await this.get<Place>(`places?${params}`)) full.set(p.id, p);
    }
    return hits.flatMap((hit) => {
      const p = full.get(hit.id);
      return p ? [{ ...p, distance_km: hit.distance_km }] : [];
    });
  }
  async cities() { return this.pubRpc<CityCount[]>("place_cities_json", {}); } // single jsonb value: not capped at 1000 rows
  async slugs() { return this.paged<{ slug: string; last_verified: string }>(`places?select=slug,last_verified&status=eq.verified&order=id.asc`); }
  async inBbox(w: number, s: number, e: number, n: number, limit = 2000) {
    // Same bounds as the old RPC, but select full records so a viewport refresh
    // cannot erase facility, local-name or jamaat information in the list.
    const params = new URLSearchParams({
      select: PLACE_COLS, status: "eq.verified", order: "id.asc",
      and: `(lat.gte.${s},lat.lte.${n},lng.gte.${w},lng.lte.${e})`,
    });
    return this.paged<Place>(`places?${params}`, Math.min(Math.max(limit, 1), 5000));
  }
  async adminSearch(token: string, q: string) {
    if (!token) return null;
    const res = await this.rpc("admin_search_places", { p_token: token, p_q: q, p_limit: 100 });
    return "unauthorized" in res ? null : (res.data as Place[]);
  }
  async adminUpdate(token: string, id: string, patch: Record<string, unknown>) {
    if (!token) return "unauthorized" as const;
    const res = await this.rpc("admin_update_place", { p_token: token, p_id: id, p: patch });
    if ("unauthorized" in res) return "unauthorized" as const;
    const d = res.data as Place | null;
    return d && d.id ? d : null;
  }
  async adminDelete(token: string, id: string) {
    if (!token) return "unauthorized" as const;
    const res = await this.rpc("admin_delete_place", { p_token: token, p_id: id });
    if ("unauthorized" in res) return "unauthorized" as const;
    return res.data === true;
  }
  async adminSetAccess(token: string, id: string, patch: Record<string, unknown>) {
    if (!token) return "unauthorized" as const;
    const res = await this.rpc("admin_set_access", { p_token: token, p_id: id, p: patch });
    if ("unauthorized" in res) return "unauthorized" as const;
    const d = res.data as Place | null;
    return d && d.id ? d : null;
  }
  async addSubmission(s: Omit<Submission, "id" | "status" | "created_at">, ipHash = "", submissionId?: string) {
    // Server-only RPC: it checks the server-held admin token, applies the per-IP rate limit and inserts.
    const res = await this.rpc("server_submit", { p_token: process.env.ADMIN_TOKEN ?? "", p_ip_hash: ipHash, p_kind: s.kind, p_place_id: s.place_id ?? null, p_payload: s.payload, p_max: 5, p_id: submissionId });
    if ("unauthorized" in res) throw new Error("server_submit unauthorized: check ADMIN_TOKEN");
    return { ...s, id: String(res.data), status: "pending" as const, created_at: new Date().toISOString() };
  }
  private async rpc(fn: string, args: Record<string, unknown>) {
    const r = await fetch(`${this.url}/rest/v1/rpc/${fn}`, { method: "POST", cache: "no-store", headers: this.headers(), body: JSON.stringify(args) });
    if (r.status === 401 || r.status === 403) return { unauthorized: true as const };
    if (!r.ok) {
      const t = await r.text();
      if (t.includes("unauthorized")) return { unauthorized: true as const };
      if (t.includes("rate_limited")) throw new RateLimitError();
      throw new Error(`Supabase rpc ${fn} failed: ${r.status} ${t.slice(0, 200)}`);
    }
    return { data: await r.json() };
  }
  async listSubmissions(token: string) {
    if (!token) return null;
    const res = await this.rpc("admin_list_submissions_with_places", { p_token: token });
    return "unauthorized" in res ? null : (res.data as QueueSubmission[]);
  }
  async setSubmissionStatus(token: string, id: string, status: Submission["status"]) {
    if (!token) return "unauthorized" as const;
    const res = await this.rpc("admin_set_submission_status", { p_token: token, p_id: id, p_status: status });
    if ("unauthorized" in res) return "unauthorized" as const;
    return (res.data as Submission | null) ?? null;
  }
}

export const usingSupabase = !!(SB_URL && SB_KEY);
export const repo: PlaceRepository = SB_URL && SB_KEY ? new SupabaseRepository(SB_URL, SB_KEY) : new JsonRepository();
