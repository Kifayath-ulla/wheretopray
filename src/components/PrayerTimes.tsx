"use client";
import { useMemo } from "react";
import Link from "next/link";
import { CalculationMethod, Coordinates, Madhab, PrayerTimes as Adhan } from "adhan";
import { usePrayerDay, usePrayerSettings } from "@/lib/prayerSettings";

// Times are computed on the device with the open-source "adhan" library: no network call, nothing sent anywhere, works offline.
const ROWS = [["fajr", "Fajr"], ["sunrise", "Sunrise"], ["dhuhr", "Zuhr"], ["asr", "Asr"], ["maghrib", "Maghrib"], ["isha", "Isha"]] as const;
const METHODS = { karachi: ["Karachi", () => CalculationMethod.Karachi()], mwl: ["MWL", () => CalculationMethod.MuslimWorldLeague()] } as const;

const fmt = (d: Date) => d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export default function PrayerTimes({ lat, lng }: { lat: number; lng: number }) {
  const { method, school } = usePrayerSettings();
  const day = usePrayerDay();
  const t = useMemo(() => {
    if (!day) return null;
    const p = METHODS[method][1](); p.madhab = school === "hanafi" ? Madhab.Hanafi : Madhab.Shafi;
    // adhan works on the calendar date; use today's date in India.
    const [y, mo, d] = day.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).split("-").map(Number);
    return new Adhan(new Coordinates(lat, lng), new Date(y, mo - 1, d), p);
  }, [lat, lng, method, school, day]);
  return (
    <section className="card p-5" data-testid="prayer-times">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Calculated start times</h2>
        <Link href="/settings" className="inline-flex min-h-11 items-center text-sm font-medium text-accent-text underline">Settings</Link>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-center sm:grid-cols-6">
        {ROWS.map(([k, n]) => {
          return (
            <div key={k} className={`rounded-2xl px-2 py-3 ${k === "sunrise" ? "bg-surface-2/60" : "bg-surface-2"}`}>
              <dt className="text-xs font-medium text-ink-3">{n}</dt>
              <dd className="mt-0.5 text-base font-semibold tabular-nums tracking-tight">{t ? fmt(t[k]) : <span className="inline-block h-5 w-12 animate-pulse rounded bg-hairline" />}</dd>
            </div>
          );
        })}
      </dl>
      <p className="mt-3 text-xs text-ink-3">
        Today at this place, calculated on your device. {METHODS[method][0]} method · {school === "hanafi" ? "Hanafi" : "Shafi'i"} Asr. These are prayer start times, not jamaat.
      </p>
    </section>
  );
}
