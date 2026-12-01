"use client";

import { placeJamaatRows } from "@/lib/placeJamaat";
import type { Place } from "@/lib/types";
import { usePrayerDay } from "@/lib/prayerSettings";
import JamaatConfirm from "./JamaatConfirm";
import JamaatTimingForm from "./JamaatTimingForm";

export default function CommunityJamaat({ place, prefill }: { place: Place; prefill: Record<string, string> }) {
  const day = usePrayerDay();
  const friday = day ? new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "Asia/Kolkata" }).format(day) === "Fri" : false;
  const slots = day ? placeJamaatRows(place, friday) : [];
  const hasTimes = placeJamaatRows(place, true).length > 0;
  return (
    <section className="card overflow-hidden" aria-labelledby="jamaat-heading" data-testid="community-jamaat">
      <div className="space-y-3 p-5">
        <div>
          <p className="eyebrow text-accent-text">Community times</p>
          <h2 id="jamaat-heading" className="text-xl font-semibold">Today&apos;s jamaat</h2>
        </div>
        {!day ? <p className="text-sm text-ink-2">Loading today&apos;s times...</p> : slots.length ? (
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {slots.map((slot) => <div key={slot.key} className="min-w-0 rounded-2xl bg-accent-soft px-3 py-3"><dt className="text-sm text-ink-2">{slot.label}</dt><dd className="mt-1 break-words text-xl font-semibold tabular-nums text-accent-text">{slot.time}</dd></div>)}
          </dl>
        ) : <p className="text-sm text-ink-2">No community jamaat times for today yet.{hasTimes ? " Jumu'ah times are shown on Fridays." : " Pray here? Add the times you know."}</p>}
        <p className="text-xs text-ink-3">Added by people who pray here, not calculated. Please confirm locally.</p>
      </div>
      {hasTimes ? <div id="jamaat-timings" tabIndex={-1} className="scroll-mt-24"><JamaatConfirm placeId={place.id} placeName={place.name} confirmedAt={place.jamaat_confirmed_at} prefill={prefill} canConfirm={slots.length > 0} embedded /></div> : <JamaatTimingForm placeId={place.id} placeName={place.name} embedded />}
    </section>
  );
}
