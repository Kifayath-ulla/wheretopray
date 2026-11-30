export const GOOGLE_DIRECTIONS_LABEL = "Directions in Google Maps";

export function googleDirectionsUrl({ lat, lng }: { lat?: number | null; lng?: number | null }): string | null {
  if (typeof lat !== "number" || !Number.isFinite(lat) || Math.abs(lat) > 90 ||
      typeof lng !== "number" || !Number.isFinite(lng) || Math.abs(lng) > 180) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lng.toFixed(6)}`;
}
