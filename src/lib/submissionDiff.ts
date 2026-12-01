import type { Submission } from "./data";
import type { Place } from "./types";
import { jamaatPrefill, parseClock } from "./jamaatPick";

export type QueueSubmission = Submission & { current_place: Place | null };
const fields: Record<string, string> = {
  name: "Name", type: "Type", address: "Street / landmark", area: "Area", city: "City", state: "State", country: "Country",
  lat: "Latitude", lng: "Longitude", jumuah_time: "Jumu'ah", women_section: "Women's section", wudu: "Wudu", parking: "Parking",
  access: "Visitor access", access_notes: "How to get in", opening_hours: "Opening hours",
};
const automaticFixFields = new Set(["name", "address", "lat", "lng", "jumuah_time"]);
const display = (value: unknown) => value == null || value === "" ? "Not recorded" : value === true || value === "yes" ? "Yes" : value === false || value === "no" ? "No" : String(value).replaceAll("_", " ");

/** Compare only submitted, nonblank fields: omitted timings never mean deletion. */
export function submissionDiff(s: QueueSubmission) {
  const current = s.current_place;
  const timings = current ? jamaatPrefill(current) : {};
  const rows: { key: string; label: string; before: string; after: string; manual: boolean }[] = [];
  for (const [key, value] of Object.entries(s.payload)) {
    if (value == null || String(value).trim() === "") continue;
    const prayer = /^jamaat_(fajr|zuhr|asr|maghrib|isha)$/.test(key) ? key.slice(7) : null;
    if (!(key in fields) && !prayer) continue;
    const previous = prayer ? timings[prayer] : key === "jumuah_time" ? timings.jumuah : current?.[key as keyof Place];
    const minutes = prayer || key === "jumuah_time" ? parseClock(String(value)) : null;
    const normalized = minutes == null ? value : `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    const before = display(previous), after = display(normalized);
    if (before === after) continue;
    rows.push({ key, label: fields[key] ?? `${prayer} jamaat`, before, after, manual: s.kind === "fix" && !prayer && !automaticFixFields.has(key) });
  }
  if (s.payload.issue === "Permanently closed") rows.push({ key: "status", label: "Listing status", before: display(current?.status), after: "Closed", manual: false });
  return rows;
}

export function submissionPoint(s: QueueSubmission) {
  const lat = s.payload.lat, lng = s.payload.lng;
  if (lat != null && lng != null && String(lat).trim() && String(lng).trim() && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && Math.abs(Number(lat)) <= 90 && Math.abs(Number(lng)) <= 180) return { lat: Number(lat), lng: Number(lng), proposed: true };
  return s.current_place ? { lat: s.current_place.lat, lng: s.current_place.lng, proposed: false } : null;
}
