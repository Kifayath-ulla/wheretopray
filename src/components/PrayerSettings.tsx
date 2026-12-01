"use client";

import { usePrayerSettings } from "@/lib/prayerSettings";

export default function PrayerSettings() {
  const { method, school, setMethod, setSchool } = usePrayerSettings();
  return (
    <section className="card space-y-5 p-5">
      <h2 className="text-lg font-semibold">Calculated prayer times</h2>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Calculation method</legend>
        {([ ["karachi", "Karachi"], ["mwl", "Muslim World League (MWL)"] ] as const).map(([value, label]) => <label key={value} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl bg-surface-2 px-3"><input type="radio" name="method" value={value} checked={method === value} onChange={() => setMethod(value)} />{label}</label>)}
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Asr method</legend>
        {([ ["hanafi", "Hanafi"], ["shafi", "Shafi'i"] ] as const).map(([value, label]) => <label key={value} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl bg-surface-2 px-3"><input type="radio" name="asr" value={value} checked={school === value} onChange={() => setSchool(value)} />{label}</label>)}
      </fieldset>
      <p className="text-sm text-ink-2">Saved on this device for every place. These preferences change calculated start times only, never community jamaat times.</p>
    </section>
  );
}
