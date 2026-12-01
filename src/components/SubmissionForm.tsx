"use client";
import { useEffect, useId, useRef, useState } from "react";
import Script from "next/script";
import { PLACE_TYPES } from "@/lib/types";
import ContributionLocation, { useContributionLocation } from "./ContributionLocation";

const TS_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
declare global { interface Window { turnstile?: { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id?: string) => void; remove: (id: string) => void } } }

export default function SubmissionForm({ kind, placeId, placeName, prefill, timingOnly, point }: { kind: "new_place" | "fix"; placeId?: string; placeName?: string; prefill?: Record<string, string>; timingOnly?: boolean; point?: { lat: number; lng: number } }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  const [issue, setIssue] = useState(prefill || timingOnly ? "Timings" : "Wrong name");
  const [access, setAccess] = useState("");
  const issueId = useId();
  const started = useRef(Date.now());
  const attempt = useRef<{ key: string; payload: Record<string, FormDataEntryValue> } | undefined>(undefined);
  const needsLocation = kind === "new_place" || (!timingOnly && issue === "Wrong location");
  const location = useContributionLocation(needsLocation, () => { attempt.current = undefined; }, point, kind === "new_place");
  const locationBlocked = needsLocation && (location.pending || (!location.coordinates && (kind === "new_place" || !!location.typed.lat.trim() || !!location.typed.lng.trim())));
  const tsEl = useRef<HTMLDivElement>(null);
  const tsToken = useRef("");
  const tsId = useRef<string | undefined>(undefined);

  function renderTurnstile() {
    if (!TS_KEY || !tsEl.current || !window.turnstile || tsId.current) return;
    tsId.current = window.turnstile.render(tsEl.current, { sitekey: TS_KEY, callback: (t: string) => { tsToken.current = t; }, "expired-callback": () => { tsToken.current = ""; }, "error-callback": () => { tsToken.current = ""; } });
  }
  useEffect(() => {
    renderTurnstile();
    return () => { if (tsId.current) window.turnstile?.remove(tsId.current); tsId.current = undefined; };
  }, []);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || locationBlocked) return;
    if (TS_KEY && !tsToken.current) { setErr("Please complete the captcha."); return; }
    const payload = Object.fromEntries(new FormData(e.currentTarget).entries());
    if (needsLocation && location.coordinates) Object.assign(payload, location.coordinates);
    if (kind === "new_place") {
      const fallbackCity = location.edited.city === undefined && !location.addr.city && location.pin && location.pin.lat > 12.6 && location.pin.lat < 13.45 && location.pin.lng > 77.2 && location.pin.lng < 78;
      const city = fallbackCity ? "Bengaluru" : location.addr.city.trim();
      if (city.length < 2) {
        const details = location.cityInput.current?.closest("details");
        if (details) details.open = true;
        location.cityInput.current?.focus(); setErr("Please enter the city."); return;
      }
      Object.assign(payload, location.addr, { city, state: fallbackCity ? "Karnataka" : location.addr.state, country: location.country });
      payload.notes = [String(payload.notes || "Add a place"), location.geo ? `GPS accuracy ${location.geo.acc} m` : "", location.pin?.source === "manual" ? "pin adjusted by user" : ""].filter(Boolean).join("; ");
    }
    if (kind === "fix" && prefill) {
      for (const field of e.currentTarget.querySelectorAll<HTMLInputElement>('input[type="time"][name], input[name="jumuah_time"]')) {
        if (field.value === field.defaultValue) delete payload[field.name];
      }
    }
    delete (payload as Record<string, unknown>)["cf-turnstile-response"];
    setErr("");
    setBusy(true);
    try {
      const submitted = attempt.current ??= { key: crypto.randomUUID(), payload };
      const res = await fetch("/api/submissions", {
        method: "POST", headers: { "content-type": "application/json", "Idempotency-Key": submitted.key },
        body: JSON.stringify({ kind, place_id: placeId, payload: submitted.payload, started_at: started.current, turnstile: tsToken.current || undefined }),
      });
      if (res.ok || (res.status >= 400 && res.status < 500)) attempt.current = undefined;
      if (res.ok) {
        if (tsId.current) window.turnstile?.remove(tsId.current);
        tsId.current = undefined;
        setDone(true);
        return;
      }
      setErr((await res.json().catch(() => ({}))).error ?? "Something went wrong");
    } catch {
      setErr("Could not send your submission. Check your connection and try again.");
    } finally {
      setBusy(false);
      tsToken.current = "";
      if (tsId.current) window.turnstile?.reset(tsId.current);
    }
  }

  if (done) return <div className="space-y-3 rounded-xl bg-accent-soft p-4 text-accent-text" role="status"><p>{kind === "new_place" ? "JazakAllah khair. Your place was sent for review." : "Thank you - your correction is in the moderation queue."}</p>{kind === "new_place" && <a href="/add" className="btn btn-secondary min-h-12">Add another</a>}</div>;
  const field = "w-full h-12 px-4 text-base";
  return (
    <form onSubmit={onSubmit} onChange={() => { attempt.current = undefined; }} className="space-y-3">
      {TS_KEY && <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={renderTurnstile} />}
      {/* Honeypot: hidden from people, bots tend to fill it. */}
      <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
        <label>Website <input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      {kind === "new_place" ? (
        <>
          <ContributionLocation location={location} />
          <label className="block space-y-1.5"><span className="text-sm font-medium text-ink-2">Name</span><input name="name" required minLength={3} maxLength={150} placeholder="e.g. Masjid-e-Noor" className={field} /></label>
          <label className="block space-y-1.5"><span className="text-sm font-medium text-ink-2">Type</span><select name="type" className={field} defaultValue="mosque">{PLACE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
          <details className="rounded-xl border border-hairline p-3"><summary className="min-h-11 cursor-pointer content-center font-medium">Facilities and visitor access (optional)</summary>
          <div className="flex flex-wrap gap-3 text-sm">
            <label><input type="checkbox" name="women_section" value="yes" /> Has a women&apos;s section</label>
            <label><input type="checkbox" name="wudu" value="yes" /> Wudu</label>
            <label><input type="checkbox" name="parking" value="yes" /> Parking</label>
          </div>
          <div className="mt-3 space-y-3" data-testid="visitor-access">
            <label className="block space-y-1">Who can pray here?<select name="access" value={access} onChange={(e) => setAccess(e.target.value)} className={field}><option value="">Not sure</option><option value="public">Anyone can walk in</option><option value="customers">Customers or visitors of the venue</option><option value="ask">Ask at reception or security first</option><option value="private">Invited visitors only</option></select></label>
            <label className="block space-y-1">How to get in<textarea name="access_notes" maxLength={600} rows={3} className="w-full px-4 py-3" /></label>
            <label className="block space-y-1">Opening hours<input name="opening_hours" maxLength={200} className={field} /></label>
            {(access === "ask" || access === "private") && <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="authorized" value="yes" className="mt-1 h-5 w-5" /> I am the owner or authorised to invite visitors to pray here. Private spaces are only listed with this permission.</label>}
          </div></details>
        </>
      ) : (
        <>
          <p className="text-sm text-ink-2">Reporting a fix for <b>{placeName}</b></p>
          {timingOnly ? (
            <input type="hidden" name="issue" value="Timings" />
          ) : (
            <>
              <div className="space-y-1.5">
                <label htmlFor={issueId} className="block text-sm font-medium text-ink-2">What needs correcting?</label>
                <select id={issueId} name="issue" className={field} value={issue} onChange={(e) => setIssue(e.target.value)}>
                  <option>Wrong name</option><option>Wrong location</option><option>Wrong type</option><option>Timings</option><option>Facilities</option><option>Permanently closed</option><option>Other</option>
                </select>
              </div>
              <label className="block space-y-1">Corrected name (optional)<input name="name" maxLength={150} placeholder="Corrected name (optional)" className={field} /></label>
              <label className="block space-y-1">Corrected address (optional)<input name="address" maxLength={500} placeholder="Corrected address (optional)" className={field} /></label>
              {issue === "Wrong location" && <ContributionLocation location={location} address={false} />}
              {(issue === "Facilities" || issue === "Wrong type") && <p className="text-sm text-ink-2">Describe the correction below. A moderator will update the current record.</p>}
            </>
          )}
        </>
      )}
          <fieldset className="space-y-2 rounded-xl border border-hairline p-3">
            <legend className="px-1 text-xs font-medium text-ink-2">Jamaat times here (optional, only if you know them)</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(["fajr", "zuhr", "asr", "maghrib", "isha"] as const).map((k) => (
                <label key={k} className="text-xs capitalize text-ink-2">{k}<input name={`jamaat_${k}`} type="time" defaultValue={prefill?.[k] ?? ""} className="mt-0.5 h-11 w-full px-2 text-sm" /></label>
              ))}
              <label className={`text-xs text-ink-2 ${kind === "new_place" || (prefill?.jumuah && !/^\d{2}:\d{2}$/.test(prefill.jumuah)) ? "col-span-2 sm:col-span-3" : ""}`}>Jumu&apos;ah{kind === "new_place" || (prefill?.jumuah && !/^\d{2}:\d{2}$/.test(prefill.jumuah)) ? <><input name="jumuah_time" type="text" maxLength={1000} placeholder="e.g. 1:30 PM" defaultValue={prefill?.jumuah} className="mt-0.5 h-11 w-full px-2 text-sm" /><span className="mt-1 block text-ink-3">Keep all sessions in this schedule when correcting a time.</span></> : <input name="jumuah_time" type="time" defaultValue={prefill?.jumuah ?? ""} className="mt-0.5 h-11 w-full px-2 text-sm" />}</label>
            </div>
          </fieldset>
      <label className="block space-y-1.5"><span className="text-sm text-ink-2">{kind === "fix" ? "Correction details (required)" : "Notes (optional)"}</span><textarea name="notes" maxLength={800} placeholder={timingOnly ? "Timing details (required)" : kind === "fix" ? "What should be corrected? *" : "Notes (iqama times, facilities, who runs it)"} required={kind === "fix"} minLength={kind === "fix" ? 5 : undefined} defaultValue={prefill ? "Jamaat times have changed: " : undefined} className="w-full px-4 py-3 text-base" rows={3} /></label>
      <label className="block space-y-1.5"><span className="text-sm text-ink-2">Your email (optional)</span><input name="contact" type="email" maxLength={120} placeholder="Your email (optional)" className={field} /></label>
      {TS_KEY && <div ref={tsEl} />}
      {needsLocation && !location.coordinates && <p className="text-sm text-ink-2">{kind === "new_place" ? "Use GPS, place the pin or enter both coordinates before submitting." : "Leave the pin unchanged for an address-only correction. To move it, use GPS, place the pin or enter both valid coordinates."}</p>}
      <button disabled={busy || locationBlocked} className="btn btn-primary min-h-12 w-full">{busy ? "Sending..." : kind === "new_place" ? "Add this place" : "Submit"}</button>
      <p className="text-center text-xs text-ink-3">Every submission is reviewed before it goes live.</p>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
    </form>
  );
}
