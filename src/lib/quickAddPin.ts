export type QuickAddPin = {
  lat: number;
  lng: number;
  source: "seed" | "gps" | "manual";
};

export function confirmedPin(pin: QuickAddPin | null) {
  return pin && pin.source !== "seed" && Number.isFinite(pin.lat) && Number.isFinite(pin.lng) && Math.abs(pin.lat) <= 90 && Math.abs(pin.lng) <= 180
    ? { lat: String(pin.lat), lng: String(pin.lng) }
    : null;
}
