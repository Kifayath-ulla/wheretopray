"use client";
import { useEffect, useRef, useState } from "react";
import Script from "next/script";
import { PLACE_TYPES } from "@/lib/types";
import { confirmedPin, type QuickAddPin } from "@/lib/quickAddPin";
import { EMPTY_ADDRESS, clearAddressDetails, mergeAddressLookup, quickAddAddress } from "@/lib/quickAddAddress";
import PinPicker, { defaultPinCenter } from "@/components/PinPicker";

const TS_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
type Geo = { lat: number; lng: number; acc: number };

export default function QuickAdd() {
  const started = useRef(Date.now());
  const tsEl = useRef<HTMLDivElement>(null);
  const tsId = useRef<string | undefined>(undefined);
  const tsToken = useRef("");
  const locationRequest = useRef(0);
  const pinLookupTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cityInput = useRef<HTMLInputElement>(null);
  const attempt = useRef<{ key: string; payload: Record<string, string> } | undefined>(undefined);
  const [geo, setGeo] = useState<Geo | null>(null);
  const [pin, setPin] = useState<QuickAddPin | null>(null);
  const [geoMsg, setGeoMsg] = useState("Getting your location...");
  const [automaticAddress, setAutomaticAddress] = useState(EMPTY_ADDRESS);
  const [pinLookupPending, setPinLookupPending] = useState(false);
  const [editedAddress, setEditedAddress] = useState<Partial<typeof EMPTY_ADDRESS>>({});
  const addr = quickAddAddress(automaticAddress, editedAddress);
  const [name, setName] = useState("");
  const [type, setType] = useState("mosque");
  const [women, setWomen] = useState(false);
  const [jumuah, setJumuah] = useState("");
  const [visit, setVisit] = useState({ access: "", access_notes: "", opening_hours: "", authorized: false });
  const [hp, setHp] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [err, setErr] = useState("");

  function renderTs() {
    const t = window.turnstile;
    if (!TS_KEY || !tsEl.current || !t || tsId.current) return;
    tsId.current = t.render(tsEl.current, { sitekey: TS_KEY, callback: (v: string) => { tsToken.current = v; } });
  }

  async function reverse(lat: number, lng: number, request: number) {
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&lat=${lat}&lon=${lng}`, {
        headers: { "accept-language": "en" }, signal: AbortSignal.timeout(5000),
      });
      if (!r.ok) return;
      const { address: a } = await r.json();
      if (!a || request !== locationRequest.current) return;
      const next = {
        address: [a.house_number, a.road].filter(Boolean).join(" "),
        area: a.suburb || a.neighbourhood || a.quarter || a.village || "",
        city: a.city || a.town || a.county || a.state_district || "",
        state: a.state || "",
      };
      setAutomaticAddress((previous) => mergeAddressLookup(previous, next));
    } catch { /* address stays editable */ }
    finally { if (request === locationRequest.current) setPinLookupPending(false); }
  }

  function invalidateLocationRequest() {
    clearTimeout(pinLookupTimer.current);
    return ++locationRequest.current;
  }

  function locate(userInitiated = false) {
    const request = invalidateLocationRequest();
    setPinLookupPending(false);
    if (!navigator.geolocation) {
      setGeoMsg("Your browser has no location.");
      return;
    }
    setGeoMsg("Getting your location...");
    navigator.geolocation.getCurrentPosition(
      async (p) => {
        if (request !== locationRequest.current) return;
        const g = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy) };
        if (userInitiated && attempt.current &&
            (attempt.current.payload.lat !== String(g.lat) || attempt.current.payload.lng !== String(g.lng))) {
          attempt.current = undefined;
        }
        setGeo(g);
        setPin({ lat: g.lat, lng: g.lng, source: "gps" });
        setAutomaticAddress(EMPTY_ADDRESS);
        setGeoMsg(`Location found (accurate to about ${g.acc} m).`);
        await reverse(g.lat, g.lng, request);
      },
      (e) => {
        if (request !== locationRequest.current) return;
        setGeoMsg(e.code === 1
          ? "Location is blocked. Allow location for this site to use GPS."
          : "Could not get your location.");
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  useEffect(() => {
    // Seed from last map view / Bengaluru so the pin map can paint before GPS returns.
    setPin({ ...defaultPinCenter(), source: "seed" });
    renderTs();
    locate();
    return () => { invalidateLocationRequest(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const coordinates = confirmedPin(pin);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!coordinates || !pin || busy || pinLookupPending) return;
    const fallbackCity = editedAddress.city === undefined && !addr.city &&
      pin.lat > 12.6 && pin.lat < 13.45 && pin.lng > 77.2 && pin.lng < 78;
    const city = fallbackCity ? "Bengaluru" : addr.city.trim();
    if (city.length < 2) {
      const details = cityInput.current?.closest("details");
      if (details) details.open = true;
      cityInput.current?.focus();
      setErr("Please enter the city.");
      return;
    }
    if (TS_KEY && !tsToken.current) { setErr("Please complete the captcha."); return; }
    setErr(""); setBusy(true);
    const noteBits = ["Quick add"];
    if (geo) noteBits.push(`GPS accuracy ${geo.acc} m`);
    if (pin.source === "manual") noteBits.push("pin adjusted by user");
    const payload: Record<string, string> = {
      name, type, ...addr, city, state: fallbackCity ? "Karnataka" : addr.state, ...coordinates, country: "IN", website: hp,
      women_section: women ? "yes" : "", jumuah_time: jumuah,
      notes: noteBits.join("; "),
      access: visit.access, access_notes: visit.access_notes, opening_hours: visit.opening_hours,
      authorized: visit.authorized ? "yes" : "",
    };
    try {
      const submitted = attempt.current ??= { key: crypto.randomUUID(), payload };
      const r = await fetch("/api/submissions", {
        method: "POST",
        headers: { "content-type": "application/json", "Idempotency-Key": submitted.key },
        body: JSON.stringify({ kind: "new_place", payload: submitted.payload, started_at: started.current, turnstile: tsToken.current || undefined }),
      });
      if (r.ok || (r.status >= 400 && r.status < 500)) attempt.current = undefined;
      if (r.ok) {
        if (tsId.current) window.turnstile?.remove(tsId.current);
        tsId.current = undefined;
        setDone(name); setName(""); setJumuah(""); setWomen(false); setVisit({ access: "", access_notes: "", opening_hours: "", authorized: false }); started.current = Date.now();
      } else setErr((await r.json().catch(() => ({}))).error ?? "Something went wrong. Please try again.");
    } catch {
      setErr("Could not send your submission. Check your connection and try again.");
    } finally {
      tsToken.current = "";
      if (tsId.current) window.turnstile?.reset(tsId.current);
      setBusy(false);
    }
  }

  if (done) return (
    <div className="space-y-3 rounded-xl border border-hairline bg-accent-soft p-4">
      <p className="font-medium">JazakAllah khair. &quot;{done}&quot; was sent for review.</p>
      <button onClick={() => {
        setDone("");
        setGeo(null);
        setAutomaticAddress(EMPTY_ADDRESS);
        setEditedAddress({});
        setPin({ ...defaultPinCenter(), source: "seed" });
        locate();
      }} className="btn btn-primary w-full py-3.5">Add another</button>
      <a href="/share" className="link block text-center text-sm underline">Share with your masjid committee</a>
    </div>
  );

  const inp = "w-full h-12 px-4 text-base";
  return (
    <form onSubmit={submit} onChange={() => { attempt.current = undefined; }} className="space-y-3">
      {TS_KEY && <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={renderTs} />}
      <button type="button" onClick={() => locate(true)} className="btn btn-primary h-14 w-full text-base">Use my current location</button>
      <p className="text-sm text-ink-2" role="status">{pinLookupPending ? "Looking up the pin's address..." : geoMsg}</p>
      {pin && (
        <PinPicker
          value={pin}
          status={pin.source === "seed" ? "Pin not placed" : pin.source === "gps" ? "Pin set at your location" : "Pin set"}
          accuracyM={geo?.acc ?? null}
          gps={geo ? { lat: geo.lat, lng: geo.lng } : null}
          onChange={(v) => {
            if (v.lat !== pin.lat || v.lng !== pin.lng || pin.source === "seed") {
              attempt.current = undefined;
              const request = invalidateLocationRequest();
              setAutomaticAddress(clearAddressDetails);
              setPinLookupPending(true);
              pinLookupTimer.current = setTimeout(() => { void reverse(v.lat, v.lng, request); }, 1000);
            }
            setPin({ ...v, source: "manual" });
            setGeoMsg("");
          }}
        />
      )}
      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-ink-2">Name</span>
        <input required minLength={3} maxLength={150} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Masjid-e-Noor" className={inp} autoFocus />
      </label>
      <div className="space-y-1.5">
        <span className="text-sm font-medium text-ink-2">Type</span>
        <div className="flex flex-wrap gap-2">
          {PLACE_TYPES.map((t) => (
            <button type="button" key={t.value} onClick={() => { if (t.value !== type) attempt.current = undefined; setType(t.value); }} className={`chip min-h-11 px-4 text-sm ${type === t.value ? "!bg-accent !text-[var(--on-accent)]" : ""}`}>{t.label}</button>
          ))}
        </div>
      </div>
      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-ink-2">Jumu&apos;ah time (optional)</span>
        <input value={jumuah} onChange={(e) => setJumuah(e.target.value)} maxLength={60} placeholder="e.g. 1:30 PM" className={inp} />
      </label>
      <label className="flex min-h-12 items-center gap-3 text-base"><input type="checkbox" className="h-5 w-5" checked={women} onChange={(e) => setWomen(e.target.checked)} /> Has a women&apos;s section</label>
      <details className="text-sm" data-testid="visitor-access">
        <summary className="cursor-pointer text-gray-600 dark:text-ink-3">Visitor access and hours (offices, factories, malls...)</summary>
        <div className="mt-2 space-y-2">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-ink-2">Who can pray here?</span>
            <select value={visit.access} onChange={(e) => setVisit({ ...visit, access: e.target.value })} className={inp}>
              <option value="">Not sure</option>
              <option value="public">Anyone can walk in</option>
              <option value="customers">Customers or visitors of the venue</option>
              <option value="ask">Ask at reception or security first</option>
              <option value="private">Invited visitors only</option>
            </select>
          </label>
          <textarea value={visit.access_notes} onChange={(e) => setVisit({ ...visit, access_notes: e.target.value })} maxLength={600} rows={3} aria-label="How to get in" placeholder="How to get in, e.g. visitor gate 2, room is behind the canteen" className="w-full px-4 py-3 text-base" />
          <input value={visit.opening_hours} onChange={(e) => setVisit({ ...visit, opening_hours: e.target.value })} maxLength={200} aria-label="Opening hours" placeholder="Opening hours, e.g. Mon-Sat 9am-7pm" className={inp} />
          {(visit.access === "ask" || visit.access === "private") && (
            <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-5 w-5" checked={visit.authorized} onChange={(e) => setVisit({ ...visit, authorized: e.target.checked })} /> I am the owner or authorised to invite visitors to pray here. Private spaces are only listed with this permission.</label>
          )}
        </div>
      </details>
      <details className="text-sm">
        <summary className="cursor-pointer text-gray-600 dark:text-ink-3">Address {addr.city ? `(${[addr.area, addr.city].filter(Boolean).join(", ")})` : "(enter if not filled in)"}</summary>
        <div className="mt-2 space-y-2">
          <input value={addr.address} onChange={(e) => setEditedAddress({ ...editedAddress, address: e.target.value })} aria-label="Street / landmark" placeholder="Street / landmark" className={inp} />
          <input value={addr.area} onChange={(e) => setEditedAddress({ ...editedAddress, area: e.target.value })} aria-label="Area" placeholder="Area" className={inp} />
          <input ref={cityInput} value={addr.city} onChange={(e) => setEditedAddress({ ...editedAddress, city: e.target.value })} aria-label="City" placeholder="City" className={inp} />
        </div>
      </details>
      <input tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} name="website" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />
      <div ref={tsEl} />
      {err && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{err}</p>}
      {!coordinates && <p id="quick-add-pin-required" className="text-sm text-ink-2">Use GPS or place the pin on the map before adding this place.</p>}
      <button disabled={busy || pinLookupPending || !coordinates} aria-describedby={!coordinates ? "quick-add-pin-required" : undefined} className="btn btn-primary w-full py-4 text-lg">{busy ? "Sending..." : "Add this place"}</button>
      <p className="text-center text-xs text-gray-500 dark:text-ink-3">Photos: send them to the masjid page later via &quot;Suggest a fix&quot;. We do not store photos yet.</p>
    </form>
  );
}
