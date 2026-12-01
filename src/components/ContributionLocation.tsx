"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { confirmedPin, type QuickAddPin } from "@/lib/quickAddPin";
import { EMPTY_ADDRESS, clearAddressDetails, mergeAddressLookup, quickAddAddress } from "@/lib/quickAddAddress";

const PinPicker = dynamic(() => import("./PinPicker"), { ssr: false });
type Point = { lat: number; lng: number };

/** Location state is shared by add and location corrections, never by timing-only fixes. */
export function useContributionLocation(enabled: boolean, onEdit: () => void, initial?: Point, autoLocate = true) {
  const [pin, setPin] = useState<QuickAddPin | null>(null);
  const [geo, setGeo] = useState<(Point & { acc: number }) | null>(null);
  const [message, setMessage] = useState("Getting your location...");
  const [automatic, setAutomatic] = useState(EMPTY_ADDRESS);
  const [edited, setEdited] = useState<Partial<typeof EMPTY_ADDRESS>>({});
  const [typed, setTyped] = useState({ lat: "", lng: "" });
  const [country, setCountry] = useState("IN");
  const [pending, setPending] = useState(false);
  const [locating, setLocating] = useState(false);
  const request = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cityInput = useRef<HTMLInputElement>(null);
  const editRef = useRef(onEdit);
  editRef.current = onEdit;

  function invalidate() { clearTimeout(timer.current); setLocating(false); return ++request.current; }
  async function reverse(point: Point, id: number) {
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&lat=${point.lat}&lon=${point.lng}`, { headers: { "accept-language": "en" }, signal: AbortSignal.timeout(5000) });
      if (!r.ok) return;
      const { address: a } = await r.json();
      if (!a || id !== request.current) return;
      setAutomatic((previous) => mergeAddressLookup(previous, {
        address: [a.house_number, a.road].filter(Boolean).join(" "),
        area: a.suburb || a.neighbourhood || a.quarter || a.village || "",
        city: a.city || a.town || a.county || a.state_district || "", state: a.state || "",
      }));
      if (a.country_code) setCountry(a.country_code.toUpperCase());
    } catch { /* Coordinates and all address fields remain editable offline. */ }
    finally { if (id === request.current) setPending(false); }
  }
  function locate(userInitiated = false) {
    const id = invalidate();
    setPending(false);
    if (!navigator.geolocation) { setMessage("Your browser has no location. Type coordinates below."); return; }
    setLocating(true);
    setMessage("Getting your location...");
    navigator.geolocation.getCurrentPosition((p) => {
      if (id !== request.current) return;
      setLocating(false);
      setPending(true);
      const point = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) };
      if (userInitiated) editRef.current();
      setGeo({ ...point, acc: Math.round(p.coords.accuracy) });
      setPin({ ...point, source: "gps" });
      setTyped({ lat: String(point.lat), lng: String(point.lng) });
      setAutomatic(EMPTY_ADDRESS);
      setMessage(`Location found (accurate to about ${Math.round(p.coords.accuracy)} m).`);
      void reverse(point, id);
    }, (e) => {
      if (id === request.current) {
        setLocating(false);
        setMessage(e.code === 1 ? "Location is blocked. Allow location for this site, place a pin or type coordinates below." : "Could not get your location. Place a pin or type coordinates below.");
      }
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  }
  useEffect(() => {
    if (!enabled) return;
    setTyped({ lat: "", lng: "" });
    setPending(false);
    let center = initial ?? { lat: 12.9716, lng: 77.5946 };
    if (!initial) {
      try {
        const stored = JSON.parse(sessionStorage.getItem("wtp-loc") ?? "null");
        if (stored && Number.isFinite(stored.lat) && Number.isFinite(stored.lng)) center = stored;
      } catch { /* use Bengaluru only as the unconfirmed map viewport */ }
    }
    setPin({ ...center, source: "seed" });
    if (autoLocate) locate();
    else setMessage("Move the pin or enter corrected coordinates. The current pin is not a correction.");
    return () => { invalidate(); };
  }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  function move(point: Point) {
    editRef.current();
    const id = invalidate();
    setAutomatic(clearAddressDetails);
    setPin({ ...point, source: "manual" });
    setTyped({ lat: String(point.lat), lng: String(point.lng) });
    setMessage("");
    setPending(true);
    timer.current = setTimeout(() => { void reverse(point, id); }, 1000);
  }
  function typeCoordinate(key: "lat" | "lng", value: string) {
    editRef.current();
    const next = { ...typed, [key]: value };
    setTyped(next);
    const id = invalidate();
    setAutomatic(clearAddressDetails);
    setPending(false);
    const point = { lat: Number(next.lat), lng: Number(next.lng) };
    if (!next.lat.trim() || !next.lng.trim() || !Number.isFinite(point.lat) || !Number.isFinite(point.lng) || Math.abs(point.lat) > 90 || Math.abs(point.lng) > 180) {
      setPin((previous) => previous ? { ...previous, source: "seed" } : null);
      return;
    }
    setPin({ ...point, source: "manual" });
    timer.current = setTimeout(() => { void reverse(point, id); }, 1000);
  }
  return { pin, geo, message, pending: pending || locating, locating, addr: quickAddAddress(automatic, edited), edited, setEdited, country, setCountry, cityInput, coordinates: confirmedPin(pin), locate, move, typed, typeCoordinate };
}

export default function ContributionLocation({ location, address = true }: { location: ReturnType<typeof useContributionLocation>; address?: boolean }) {
  const l = location;
  const field = "h-12 w-full px-4 text-base";
  return <div className="space-y-3" data-testid="contribution-location">
    <button type="button" onClick={() => l.locate(true)} className="btn btn-secondary min-h-12 w-full">Use my current location</button>
    <p className="text-sm text-ink-2" role="status">{l.pending && !l.locating ? "Looking up the pin's address..." : l.message}</p>
    {l.pin && <PinPicker value={l.pin} status={l.pin.source === "seed" ? "Pin not placed" : l.pin.source === "gps" ? "Pin set at your location" : "Pin set"} accuracyM={l.geo?.acc} gps={l.geo} onChange={l.move} />}
    <details className="rounded-xl border border-hairline p-3">
      <summary className="min-h-11 cursor-pointer content-center text-sm font-medium">Enter coordinates instead (no map or location needed)</summary>
      <p className="mb-3 text-xs text-ink-2">Use decimal degrees. Both latitude and longitude are required.</p>
      <div className="grid grid-cols-2 gap-2">
        {(["lat", "lng"] as const).map((key) => <label key={key} className="space-y-1 text-sm">{key === "lat" ? "Latitude" : "Longitude"}<input aria-label={key === "lat" ? "Latitude" : "Longitude"} placeholder={key === "lat" ? "Latitude" : "Longitude"} value={l.typed[key]} onChange={(e) => l.typeCoordinate(key, e.target.value)} inputMode="decimal" className={field} /></label>)}
      </div>
    </details>
    {address && <details className="text-sm">
      <summary className="min-h-11 cursor-pointer content-center text-ink-2">Address {l.addr.city ? `(${[l.addr.area, l.addr.city].filter(Boolean).join(", ")})` : "(enter if not filled in)"}</summary>
      <div className="mt-2 space-y-2">
        {([ ["address", "Street / landmark"], ["area", "Area"], ["city", "City"], ["state", "State"] ] as const).map(([key, label]) => <label key={key} className="block space-y-1"><span>{label}</span><input ref={key === "city" ? l.cityInput : undefined} aria-label={label} value={l.addr[key]} onChange={(e) => l.setEdited({ ...l.edited, [key]: e.target.value })} maxLength={key === "address" ? 500 : 120} className={field} /></label>)}
        <label className="block space-y-1">Country code<input aria-label="Country code" maxLength={2} value={l.country} onChange={(e) => l.setCountry(e.target.value.toUpperCase())} className={field} /></label>
      </div>
    </details>}
  </div>;
}
