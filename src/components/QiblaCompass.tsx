"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { KAABA, compassPoint, qiblaBearing } from "@/lib/qibla";
import { distanceKm, LOCATION_FIX_MAX_AGE_MS } from "@/lib/geo";
import { compassHeading } from "@/lib/compass";

type Loc = { lat: number; lng: number; label: string };
type CachedLoc = Loc & { acc?: number; approx?: boolean; t?: number };
type OrientEvt = DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number };

/** Static bearing first. Live mode requires a usable north-referenced sensor sample and an explicit tap. */
export default function QiblaCompass({ initial, compact = false }: { initial?: Loc; compact?: boolean }) {
  const [loc, setLoc] = useState<Loc | null>(initial ?? null);
  const [heading, setHeading] = useState<number | null>(null);
  const [sensor, setSensor] = useState<"idle" | "needs-permission" | "on" | "none" | "denied">("idle");
  const [listening, setListening] = useState(false);
  const [liveEnabled, setLiveEnabled] = useState(false);
  const [msg, setMsg] = useState("");
  const [manual, setManual] = useState("");

  useEffect(() => {
    if (initial) return;
    try {
      const stored = sessionStorage.getItem("wtp-loc");
      const cached = stored ? JSON.parse(stored) as CachedLoc | null : null;
      if (cached && Number.isFinite(cached.lat) && Math.abs(cached.lat) <= 90 &&
          Number.isFinite(cached.lng) && Math.abs(cached.lng) <= 180 && typeof cached.label === "string") {
        // Older Qibla fixes only recorded a label; Explore's manually chosen locations have no fix metadata.
        const isFix = "acc" in cached || "t" in cached || cached.approx === true ||
          cached.label === "your location" || cached.label.startsWith("approx. ");
        const age = typeof cached.t === "number" ? Date.now() - cached.t : Infinity;
        if (!isFix || (age >= 0 && age < LOCATION_FIX_MAX_AGE_MS)) {
          setLoc(cached);
          return;
        }
        setMsg("Your saved location is out of date. Use your location again or search below.");
      }
    } catch {}
    // Location already allowed: locate straight away instead of asking for another tap.
    navigator.permissions?.query({ name: "geolocation" }).then((st) => { if (st.state === "granted") locate(); }).catch(() => {});
  }, [initial]);

  useEffect(() => {
    if (typeof window === "undefined" || !("DeviceOrientationEvent" in window)) { setSensor("none"); return; }
    const DOE = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
    if (typeof DOE.requestPermission === "function") setSensor("needs-permission"); // iOS 13+
    else setListening(true);
  }, []);

  useEffect(() => {
    if (!listening) return;
    const unavailable = () => { setSensor("none"); setHeading(null); setLiveEnabled(false); };
    let timeout = window.setTimeout(unavailable, 3000);
    const read = (e: Event, absolute: boolean) => {
      const angle = screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0;
      const value = compassHeading(e as OrientEvt, absolute, angle);
      if (value == null) return;
      setHeading(value);
      setSensor("on");
      window.clearTimeout(timeout);
      timeout = window.setTimeout(unavailable, 3000);
    };
    const onAbs = (e: Event) => read(e, true);
    const onRel = (e: Event) => read(e, false);
    window.addEventListener("deviceorientationabsolute", onAbs, true); // Android Chrome: true-north referenced
    window.addEventListener("deviceorientation", onRel, true); // iOS Safari: webkitCompassHeading
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener("deviceorientationabsolute", onAbs, true);
      window.removeEventListener("deviceorientation", onRel, true);
    };
  }, [listening]);
  async function enableIOS() {
    try {
      const r = await (DeviceOrientationEvent as unknown as { requestPermission: () => Promise<string> }).requestPermission();
      if (r === "granted") { setSensor("idle"); setListening(true); } else setSensor("denied");
    } catch { setSensor("denied"); }
  }
  function retry() {
    const DOE = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
    if (typeof DOE.requestPermission === "function") return enableIOS();
    // A sensor may start delivering samples later; listeners remain installed.
    setSensor("none"); setListening(true);
  }

  function locate() {
    if (!("geolocation" in navigator)) return setMsg("Location is not available. Enter your area or pincode.");
    setMsg("Finding you...");
    navigator.geolocation.getCurrentPosition(
      (p) => { const l = { lat: p.coords.latitude, lng: p.coords.longitude, label: "your location", acc: Math.round(p.coords.accuracy), t: p.timestamp }; setLoc(l); setMsg(""); try { sessionStorage.setItem("wtp-loc", JSON.stringify(l)); } catch {} },
      async (e) => { try { const r = await fetch("https://ipwho.is/"); const j = await r.json(); if (j.success && j.latitude) { const l = { lat: j.latitude, lng: j.longitude, label: `approx. ${j.city || "your area"}`, approx: true, t: Date.now() }; setLoc(l); setMsg("Exact location is blocked, so I used your approximate location. Allow location in your browser for a precise direction."); try { sessionStorage.setItem("wtp-loc", JSON.stringify(l)); } catch {} return; } } catch {} setMsg(e.code === e.PERMISSION_DENIED ? "Location permission denied. Enter your area, city or pincode below." : "Could not get your location. Enter your area, city or pincode below."); },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }
  async function search(e: React.FormEvent) {
    e.preventDefault();
    const t = manual.trim(); if (!t) return;
    setMsg("Searching...");
    try {
      const qs = /^\d{6}$/.test(t) ? `postalcode=${t}&country=India` : `q=${encodeURIComponent(t)}`;
      const [hit] = await (await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&${qs}`)).json();
      if (!hit) return setMsg(`No match for "${t}".`);
      setLoc({ lat: +hit.lat, lng: +hit.lon, label: String(hit.display_name).split(",").slice(0, 2).join(",") }); setMsg("");
    } catch { setMsg("Search failed."); }
  }

  const bearing = loc ? qiblaBearing(loc.lat, loc.lng) : null;
  const dist = loc ? distanceKm(loc.lat, loc.lng, KAABA.lat, KAABA.lng) : null;
  const live = liveEnabled && sensor === "on" && heading != null;
  // Live: the dial turns by -heading so N on the dial matches real north. The needle and Kaaba sit at the qibla bearing on the dial.
  const dialRot = live ? -heading! : 0;
  const off = live && bearing != null ? ((bearing - heading! + 540) % 360) - 180 : null; // -180..180, + means turn right
  const aligned = off != null && Math.abs(off) <= 3;
  const wasAligned = useRef(false);
  useEffect(() => {
    if (aligned && !wasAligned.current) { try { navigator.vibrate?.(60); } catch {} }
    wasAligned.current = aligned;
  }, [aligned]);
  const size = compact ? "160px" : "min(300px, 78vw, 40dvh)";
  const ring = aligned ? "var(--accent)" : "var(--hairline)";

  return (
    <div className="space-y-4">
      <div className="relative mx-auto aspect-square" style={{ width: size }} aria-label="Qibla compass" role="img">
        <div className={`absolute inset-0 rounded-full transition-shadow ${aligned ? "shadow-[0_0_0_8px_var(--accent-soft)]" : "shadow-float"}`} />
        <svg viewBox="-150 -150 300 300" className="absolute inset-0 h-full w-full transition-transform duration-200 ease-out" style={{ transform: `rotate(${dialRot}deg)` }} data-testid="dial">
          <circle r="148" fill="var(--surface)" stroke={ring} strokeWidth={aligned ? 4 : 2} />
          {Array.from({ length: 72 }, (_, i) => (
            <line key={i} x1="0" y1="-140" x2="0" y2={i % 18 === 0 ? -126 : i % 2 === 0 ? -132 : -136} stroke={i % 18 === 0 ? "var(--text)" : "var(--text-3)"} strokeWidth={i % 18 === 0 ? 2.5 : 1} strokeLinecap="round" transform={`rotate(${i * 5})`} />
          ))}
          {["N", "E", "S", "W"].map((d, i) => (
            <text key={d} x="0" y="-100" textAnchor="middle" dominantBaseline="central" fontSize="18" fontWeight="700" fill={d === "N" ? "#ff3b30" : "var(--text-2)"} transform={`rotate(${i * 90}) rotate(${-i * 90 - dialRot} 0 -100)`}>{d}</text>
          ))}
          {bearing != null && (
            <g transform={`rotate(${bearing})`} data-testid="needle">
              {/* One piece from the hub to the rim: tail, shaft and arrowhead. */}
              <line x1="0" y1="30" x2="0" y2="-70" stroke="var(--accent)" strokeWidth="4" strokeLinecap="round" />
              <path d="M0,-104 L11,-70 L-11,-70 Z" fill="var(--accent)" />
              {/* Kaaba docked on the rim at the qibla bearing, kept upright. */}
              <g transform={`translate(0,-126) rotate(${-bearing - dialRot})`} data-testid="kaaba">
                <circle r="17" fill="#f4efe2" stroke="var(--accent)" strokeWidth="2.5" />
                <rect x="-9" y="-9" width="18" height="18" rx="1.5" fill="#111" />
                <rect x="-9" y="-4.5" width="18" height="3.5" fill="#d4af37" />
              </g>
            </g>
          )}
          <circle r="8" fill="var(--accent)" stroke="var(--surface)" strokeWidth="3" />
        </svg>
        {/* Fixed marker = top of your phone. */}
        <div className="absolute left-1/2 -top-2 h-0 w-0 -translate-x-1/2 border-x-[8px] border-t-[12px] border-x-transparent" style={{ borderTopColor: aligned ? "var(--accent)" : "var(--text)" }} aria-hidden="true" />
      </div>

      {bearing != null ? (
        <div className="text-center" data-testid="bearing" aria-live="polite">
          {aligned ? (
            <div className="text-3xl font-bold text-accent-text" data-testid="facing">Facing Qibla</div>
          ) : (
            <div className="text-5xl font-bold tabular-nums tracking-tight">{Math.round(bearing)}°</div>
          )}
          <div className="mt-1 text-[15px] text-ink-2">Qibla is {Math.round(bearing)}° {compassPoint(bearing)} from north · Kaaba {Math.round(dist!).toLocaleString()} km</div>
          {live && !aligned && off != null && <div className="mt-1 text-[15px] font-medium">Turn {off > 0 ? "right" : "left"} {Math.round(Math.abs(off))}°</div>}
          {!compact && <div className="mt-1 text-xs text-ink-3">From {loc!.label}</div>}
        </div>
      ) : <p className="text-center text-[15px] text-ink-2">Set your location to see the Qibla direction.</p>}

      {!compact && (
        <>
          {msg && <p className="text-center text-sm text-ink-2" role="status">{msg}</p>}
          <div className="space-y-2 text-center text-[15px] text-ink-2" data-testid="sensor-help">
            {!live && <p>Find north with a compass. Turn until N on this dial matches north, then face the Kaaba. This guide does not move with your phone.</p>}
            {sensor === "on" && <button type="button" onClick={() => setLiveEnabled((value) => !value)} aria-pressed={live} className="btn btn-tinted min-h-12 w-full text-base">{live ? "Use static bearing" : "Live compass"}</button>}
            {live && !aligned && <p>Hold the phone flat. Turn until the Kaaba is under the top marker.</p>}
            {sensor === "needs-permission" && <><p>Your browser needs permission to check the compass sensor.</p><button type="button" onClick={enableIOS} className="btn btn-secondary min-h-12 w-full text-base">Check compass sensor</button></>}
            {sensor === "denied" && <><p>Sensor permission is off. The static bearing still works.</p><button type="button" onClick={retry} className="btn btn-secondary min-h-12 w-full text-base">Check compass sensor</button></>}
            {sensor === "none" && <p>No working compass sensor detected. Use the static bearing above.</p>}
          </div>
          {initial ? (
            <Link href="/qibla" className="btn btn-secondary h-12 w-full text-base">Use a different location</Link>
          ) : (
            <>
              <button type="button" onClick={locate} className="btn btn-primary h-14 w-full text-base">Use my location</button>
              <form onSubmit={search} className="flex gap-2">
                <input value={manual} onChange={(e) => setManual(e.target.value)} aria-label="Or enter area, city or pincode" placeholder="Or enter area, city or pincode" className="h-12 min-w-0 flex-1 px-4 text-base" />
                <button className="btn btn-secondary h-12">Set</button>
              </form>
            </>
          )}
          {live && <p className="text-center text-xs text-ink-3">Keep away from metal. If it looks off, move the phone in a figure 8.</p>}
        </>
      )}
    </div>
  );
}
