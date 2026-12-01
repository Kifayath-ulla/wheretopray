"use client";

import { useEffect, useState } from "react";

export type PrayerMethod = "karachi" | "mwl";
export type AsrSchool = "hanafi" | "shafi";
const CHANGED = "wtp-prayer-settings";

/** Keep the existing storage keys so saved preferences survive the redesign. */
export function usePrayerSettings() {
  const [method, setMethod] = useState<PrayerMethod>("karachi");
  const [school, setSchool] = useState<AsrSchool>("hanafi");
  useEffect(() => {
    const read = () => {
      try {
        const m = localStorage.getItem("wtp-method");
        const s = localStorage.getItem("wtp-asr");
        setMethod(m === "mwl" ? "mwl" : "karachi");
        setSchool(s === "shafi" ? "shafi" : "hanafi");
      } catch {}
    };
    read();
    window.addEventListener("storage", read);
    window.addEventListener(CHANGED, read);
    return () => { window.removeEventListener("storage", read); window.removeEventListener(CHANGED, read); };
  }, []);
  const save = (key: string, value: string) => {
    try { localStorage.setItem(key, value); } catch {}
    window.dispatchEvent(new Event(CHANGED));
  };
  return {
    method, school,
    setMethod: (value: PrayerMethod) => { setMethod(value); save("wtp-method", value); },
    setSchool: (value: AsrSchool) => { setSchool(value); save("wtp-asr", value); },
  };
}

/** Client-only date avoids a cached server date and refreshes across midnight. */
export function usePrayerDay() {
  const [day, setDay] = useState<Date | null>(null);
  useEffect(() => {
    const refresh = () => setDay(new Date());
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);
  return day;
}
